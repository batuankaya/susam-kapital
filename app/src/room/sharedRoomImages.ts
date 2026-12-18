/**
 * Shared, reference-counted decoded-image store (Sonnet-5, tur 100). Pure TypeScript
 * (no react-native / Skia imports) so lifetime, budget and retry rules are unit-testable.
 *
 * - One decoded image per atlas key; room and wardrobe lease the same image.
 * - Images with live leases are never disposed. Unleased images are retained briefly, then disposed.
 * - Budget is reserved BEFORE decoding; unused retained images are evicted first.
 * - Bounded loader: <= maxConcurrent active, finite attempt timeout, 4 attempts (400/1200/3000 ms),
 *   hung calls are abandoned (queue advances) and their late results are discarded.
 */

import {
  ImageBudgetLedger,
  computeImageMemoryBytes,
  bytesToMiB,
  type ImageBudgetCategory,
} from '../services/memoryBudget';

export type SharedImageStatus = 'loading' | 'loaded' | 'failed' | 'missing_source' | 'released';
export type SharedImagePhase =
  | 'queued'
  | 'blocked_budget'
  | 'in_flight'
  | 'retry_wait'
  | 'decoded'
  | 'terminal';
export type SharedImageFailureKind =
  | 'none'
  | 'decode'
  | 'empty_or_invalid'
  | 'timeout'
  | 'loader_error'
  | 'stalled'
  | 'over_budget'
  | 'unresolved_uri';

export interface DecodedImageLike {
  width(): number;
  height(): number;
  dispose?: () => void;
}

export interface SharedImageSpec {
  readonly key: string;
  readonly sourceId: number;
  readonly file: string;
  readonly category: ImageBudgetCategory;
  /** Pre-decode RGBA estimate (bytes) reserved before decoding. */
  readonly estimatedBytes: number;
  /** Lower loads first. */
  readonly priority: number;
}

export interface SharedImageLoadMeta {
  readonly atlasKey: string;
  readonly file: string;
  readonly attempt: number;
  readonly maxAttempts: number;
}

export type SharedImageLoaderFn<T extends DecodedImageLike> = (
  sourceId: number,
  meta: SharedImageLoadMeta,
) => Promise<T | null>;

export interface SharedImageState<T> {
  readonly status: SharedImageStatus;
  readonly image: T | null;
  readonly phase: SharedImagePhase;
  readonly failureKind: SharedImageFailureKind;
  readonly generation: number;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly lastError: string | null;
  readonly bytes: number;
}

export interface SharedImageLease<T> {
  readonly key: string;
  getState(): SharedImageState<T>;
  subscribe(listener: () => void): () => void;
  release(): void;
}

export const SHARED_RETRY_DELAYS_MS: readonly number[] = [400, 1200, 3000];
export const SHARED_MAX_CONCURRENT = 6;
export const SHARED_ATTEMPT_TIMEOUT_MS = 10_000;
export const SHARED_RELEASE_GRACE_MS = 1_500;

type TimerHandle = ReturnType<typeof setTimeout>;

export interface SharedImageStoreOptions<T extends DecodedImageLike> {
  loader: SharedImageLoaderFn<T>;
  retryDelaysMs?: readonly number[];
  maxConcurrent?: number;
  /** Finite per-attempt time limit. */
  attemptTimeoutMs?: number;
  releaseGraceMs?: number;
  ledger?: ImageBudgetLedger;
  setTimer?: (fn: () => void, delayMs: number) => TimerHandle;
  clearTimer?: (handle: TimerHandle) => void;
}

export interface SharedImageStoreSnapshot {
  readonly entryCount: number;
  readonly leasedCount: number;
  readonly retainedCount: number;
  readonly activeCalls: number;
  readonly abandonedCalls: number;
  readonly queuedCount: number;
  readonly decodedBytes: number;
  readonly retainedBytes: number;
  readonly reservedInFlightBytes: number;
  readonly peakTrackedBytes: number;
  readonly byCategoryBytes: Readonly<Record<ImageBudgetCategory, number>>;
  /** Always false: this is a partial decoded-RGBA estimate, never a device/GPU peak. */
  readonly isDevicePeakMeasurement: false;
  readonly decodedMiB: number;
}

interface Call {
  readonly id: number;
  readonly key: string;
  readonly token: number;
  readonly reserveKey: string;
  state: 'active' | 'cancelled' | 'abandoned';
  timer: TimerHandle | null;
}

interface Entry<T extends DecodedImageLike> {
  spec: SharedImageSpec;
  refs: number;
  phase: SharedImagePhase;
  image: T | null;
  bytes: number;
  attempts: number;
  lastError: string | null;
  failureKind: SharedImageFailureKind;
  token: number;
  generation: number;
  seq: number;
  retryTimer: TimerHandle | null;
  releaseTimer: TimerHandle | null;
  call: Call | null;
  lastUse: number;
  listeners: Set<() => void>;
}

export class SharedImageStore<T extends DecodedImageLike> {
  private readonly loader: SharedImageLoaderFn<T>;
  private readonly delays: readonly number[];
  readonly maxAttempts: number;
  private readonly maxConcurrent: number;
  private readonly hardCap: number;
  private readonly attemptTimeoutMs: number;
  private readonly graceMs: number;
  private readonly ledger: ImageBudgetLedger;
  private readonly setTimer: (fn: () => void, ms: number) => TimerHandle;
  private readonly clearTimer: (h: TimerHandle) => void;

  private readonly entries = new Map<string, Entry<T>>();
  private active = 0;
  private abandoned = 0;
  private callSeq = 0;
  private seq = 0;
  private useClock = 0;
  private generationSeq = 0;
  private stallTimer: TimerHandle | null = null;
  private readonly calls = new Set<Call>();
  private destroyed = false;
  private readonly listeners = new Set<() => void>();

  constructor(options: SharedImageStoreOptions<T>) {
    this.loader = options.loader;
    this.delays = options.retryDelaysMs ?? SHARED_RETRY_DELAYS_MS;
    this.maxAttempts = this.delays.length + 1;
    this.maxConcurrent = Math.max(1, options.maxConcurrent ?? SHARED_MAX_CONCURRENT);
    this.hardCap = this.maxConcurrent * 2;
    this.attemptTimeoutMs = Math.max(1, options.attemptTimeoutMs ?? SHARED_ATTEMPT_TIMEOUT_MS);
    this.graceMs = Math.max(0, options.releaseGraceMs ?? SHARED_RELEASE_GRACE_MS);
    this.ledger = options.ledger ?? new ImageBudgetLedger();
    this.setTimer = options.setTimer ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((h) => globalThis.clearTimeout(h));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Acquire a lease. Same key shares one decoded image; priority only ever improves. */
  acquire(spec: SharedImageSpec): SharedImageLease<T> {
    let entry = this.entries.get(spec.key);
    if (entry) {
      entry.refs += 1;
      entry.lastUse = ++this.useClock;
      if (entry.releaseTimer !== null) {
        this.clearTimer(entry.releaseTimer);
        entry.releaseTimer = null;
      }
      if (spec.priority < entry.spec.priority) entry.spec = { ...entry.spec, priority: spec.priority };
    } else {
      entry = {
        spec,
        refs: 1,
        phase: 'queued',
        image: null,
        bytes: 0,
        attempts: 0,
        lastError: null,
        failureKind: 'none',
        token: 0,
        generation: ++this.generationSeq,
        seq: ++this.seq,
        retryTimer: null,
        releaseTimer: null,
        call: null,
        lastUse: ++this.useClock,
        listeners: new Set(),
      };
      this.entries.set(spec.key, entry);
    }
    let released = false;
    const key = spec.key;
    const lease: SharedImageLease<T> = {
      key,
      getState: () => (released || this.destroyed ? this.releasedState() : this.stateOf(key)),
      subscribe: (listener) => {
        const e = this.entries.get(key);
        if (!e) return () => {};
        e.listeners.add(listener);
        return () => {
          this.entries.get(key)?.listeners.delete(listener);
        };
      },
      release: () => {
        if (released) return;
        released = true;
        this.releaseRef(key);
      },
    };
    this.pump();
    this.emit(entry);
    return lease;
  }

  /** True when `bytes` can be reserved now (counting unleased retained images as evictable). */
  canReserve(category: ImageBudgetCategory, bytes: number): boolean {
    let evictable = 0;
    for (const e of this.entries.values()) {
      if (e.refs === 0 && e.image && e.spec.category === category) evictable += e.bytes;
    }
    return this.ledger.canFit(category, Math.max(0, bytes - evictable)) === null;
  }

  /** Retry failed entries that still have leases (new request generation). Returns retried keys. */
  retryFailed(): string[] {
    const retried: string[] = [];
    for (const [key, e] of this.entries) {
      if (e.refs > 0 && e.phase === 'terminal' && e.image === null) {
        e.token += 1;
        e.generation = ++this.generationSeq;
        e.attempts = 0;
        e.lastError = null;
        e.failureKind = 'none';
        e.phase = 'queued';
        e.seq = ++this.seq;
        retried.push(key);
      }
    }
    if (retried.length > 0) {
      this.pump();
      for (const key of retried) {
        const e = this.entries.get(key);
        if (e) this.emit(e);
      }
    }
    return retried;
  }

  getSnapshot(): SharedImageStoreSnapshot {
    let leased = 0;
    let retained = 0;
    let retainedBytes = 0;
    let queued = 0;
    for (const e of this.entries.values()) {
      if (e.refs > 0) leased += 1;
      if (e.refs === 0 && e.image) {
        retained += 1;
        retainedBytes += e.bytes;
      }
      if (e.phase === 'queued' || e.phase === 'blocked_budget') queued += 1;
    }
    const led = this.ledger.snapshot();
    return {
      entryCount: this.entries.size,
      leasedCount: leased,
      retainedCount: retained,
      activeCalls: this.active,
      abandonedCalls: this.abandoned,
      queuedCount: queued,
      decodedBytes: led.committedBytes,
      retainedBytes,
      reservedInFlightBytes: led.reservedBytes,
      peakTrackedBytes: led.peakBytes,
      byCategoryBytes: led.byCategory,
      isDevicePeakMeasurement: false,
      decodedMiB: bytesToMiB(led.committedBytes),
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.stallTimer !== null) this.clearTimer(this.stallTimer);
    for (const c of this.calls) {
      if (c.timer !== null) this.clearTimer(c.timer);
      c.timer = null;
    }
    this.calls.clear();
    for (const e of this.entries.values()) {
      this.clearEntryTimers(e);
      if (e.call) this.cancelCall(e);
      if (e.image) {
        e.image.dispose?.();
        e.image = null;
      }
    }
    this.entries.clear();
    this.listeners.clear();
  }

  // ------------------------------------------------------------------ internals

  private releasedState(): SharedImageState<T> {
    return {
      status: 'released',
      image: null,
      phase: 'terminal',
      failureKind: 'none',
      generation: 0,
      attempts: 0,
      maxAttempts: this.maxAttempts,
      lastError: null,
      bytes: 0,
    };
  }

  private stateOf(key: string): SharedImageState<T> {
    const e = this.entries.get(key);
    if (!e) return this.releasedState();
    let status: SharedImageStatus;
    if (e.image) status = 'loaded';
    else if (e.phase === 'terminal') status = 'failed';
    else status = 'loading';
    return {
      status,
      image: e.image,
      phase: e.image ? 'decoded' : e.phase,
      failureKind: e.failureKind,
      generation: e.generation,
      attempts: e.attempts,
      maxAttempts: this.maxAttempts,
      lastError: e.lastError,
      bytes: e.bytes,
    };
  }

  private emit(e: Entry<T>): void {
    for (const l of Array.from(e.listeners)) l();
    for (const l of Array.from(this.listeners)) l();
  }

  private clearEntryTimers(e: Entry<T>): void {
    if (e.retryTimer !== null) {
      this.clearTimer(e.retryTimer);
      e.retryTimer = null;
    }
    if (e.releaseTimer !== null) {
      this.clearTimer(e.releaseTimer);
      e.releaseTimer = null;
    }
  }

  private releaseRef(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    e.refs = Math.max(0, e.refs - 1);
    if (e.refs > 0) return;
    if (e.image) {
      // Retain briefly (reuse / still-in-last-frame safety), then dispose; never while leased.
      if (e.releaseTimer !== null) this.clearTimer(e.releaseTimer);
      e.releaseTimer = this.setTimer(() => {
        e.releaseTimer = null;
        this.disposeIfUnleased(e);
        this.pump();
      }, this.graceMs);
      this.emit(e);
      return;
    }
    // Not loaded: cancel the request. Late results are discarded.
    e.token += 1;
    this.clearEntryTimers(e);
    if (e.call) this.cancelCall(e);
    this.entries.delete(key);
    this.emit(e);
    this.pump();
  }

  private cancelCall(e: Entry<T>): void {
    const call = e.call;
    e.call = null;
    if (call && call.state === 'active') call.state = 'cancelled';
  }

  private disposeIfUnleased(e: Entry<T>): void {
    if (e.refs > 0 || !e.image) return;
    this.ledger.release(e.spec.key);
    e.image.dispose?.();
    e.image = null;
    e.bytes = 0;
    this.entries.delete(e.spec.key);
  }

  private evictRetainedFor(category: ImageBudgetCategory, bytes: number): void {
    const retained = Array.from(this.entries.values())
      .filter((e) => e.refs === 0 && e.image)
      .sort((a, b) => a.lastUse - b.lastUse);
    for (const e of retained) {
      if (this.ledger.canFit(category, bytes) === null) return;
      if (e.releaseTimer !== null) {
        this.clearTimer(e.releaseTimer);
        e.releaseTimer = null;
      }
      this.disposeIfUnleased(e);
    }
  }

  private pump(): void {
    if (this.destroyed) return;
    for (;;) {
      if (this.active >= this.maxConcurrent || this.active + this.abandoned >= this.hardCap) break;
      const queued = Array.from(this.entries.values())
        .filter((e) => e.refs > 0 && (e.phase === 'queued' || e.phase === 'blocked_budget'))
        .sort((a, b) => a.spec.priority - b.spec.priority || a.seq - b.seq);
      if (queued.length === 0) break;
      let launched = false;
      for (const e of queued) {
        if (this.ledger.canFit(e.spec.category, e.spec.estimatedBytes) !== null) {
          this.evictRetainedFor(e.spec.category, e.spec.estimatedBytes);
        }
        const deny = this.ledger.canFit(e.spec.category, e.spec.estimatedBytes);
        if (deny === null) {
          this.launch(e);
          launched = true;
          break;
        }
        if (this.ledger.neverFits(e.spec.category, e.spec.estimatedBytes)) {
          // Even an empty ledger could not hold it.
          this.fail(e, 'over_budget', `Budget ${deny} exceeded for ${e.spec.key}`);
          launched = true;
          break;
        }
        if (e.phase !== 'blocked_budget') {
          e.phase = 'blocked_budget';
          this.emit(e);
        }
      }
      if (!launched) break;
    }
    this.armStallWatch();
  }

  /** Saturated by abandoned calls with nothing active: fail the queue instead of waiting forever. */
  private armStallWatch(): void {
    const saturated = this.active === 0 && this.active + this.abandoned >= this.hardCap;
    let hasQueue = false;
    for (const e of this.entries.values()) {
      if (e.refs > 0 && (e.phase === 'queued' || e.phase === 'blocked_budget')) {
        hasQueue = true;
        break;
      }
    }
    if (!saturated || !hasQueue) {
      if (this.stallTimer !== null) {
        this.clearTimer(this.stallTimer);
        this.stallTimer = null;
      }
      return;
    }
    if (this.stallTimer !== null) return;
    this.stallTimer = this.setTimer(() => {
      this.stallTimer = null;
      if (this.active !== 0 || this.active + this.abandoned < this.hardCap) {
        this.pump();
        return;
      }
      for (const e of Array.from(this.entries.values())) {
        if (e.refs > 0 && (e.phase === 'queued' || e.phase === 'blocked_budget')) {
          this.fail(e, 'stalled', `Loader saturated by ${this.abandoned} hung requests`);
        }
      }
    }, this.attemptTimeoutMs);
  }

  private launch(e: Entry<T>): void {
    const id = ++this.callSeq;
    const reserveKey = `${e.spec.key}#${id}`;
    this.ledger.reserve(reserveKey, e.spec.category, e.spec.estimatedBytes);
    e.attempts += 1;
    e.phase = 'in_flight';
    e.lastError = null;
    const call: Call = { id, key: e.spec.key, token: e.token, reserveKey, state: 'active', timer: null };
    e.call = call;
    this.calls.add(call);
    this.active += 1;
    const meta: SharedImageLoadMeta = {
      atlasKey: e.spec.key,
      file: e.spec.file,
      attempt: e.attempts,
      maxAttempts: this.maxAttempts,
    };
    call.timer = this.setTimer(() => this.onTimeout(call), this.attemptTimeoutMs);
    this.emit(e);
    let p: Promise<T | null>;
    try {
      p = Promise.resolve(this.loader(e.spec.sourceId, meta));
    } catch (err) {
      p = Promise.reject(err);
    }
    p.then(
      (img) => this.onSettled(call, img, null),
      (err) => this.onSettled(call, null, err instanceof Error ? err.message : String(err)),
    );
  }

  private onTimeout(call: Call): void {
    call.timer = null;
    if (call.state === 'abandoned') return;
    const wasCancelled = call.state === 'cancelled';
    call.state = 'abandoned';
    this.active = Math.max(0, this.active - 1);
    this.abandoned += 1;
    this.ledger.release(call.reserveKey);
    const e = this.entries.get(call.key);
    if (!wasCancelled && e && e.call === call && e.token === call.token) {
      e.call = null;
      this.attemptFailed(e, 'timeout', `Timed out after ${this.attemptTimeoutMs} ms for ${call.key}`);
    }
    this.pump();
  }

  private onSettled(call: Call, img: T | null, error: string | null): void {
    if (this.destroyed) {
      img?.dispose?.();
      return;
    }
    if (call.timer !== null) {
      this.clearTimer(call.timer);
      call.timer = null;
    }
    this.calls.delete(call);
    if (call.state === 'abandoned') {
      this.abandoned = Math.max(0, this.abandoned - 1);
      img?.dispose?.();
      this.pump();
      return;
    }
    this.active = Math.max(0, this.active - 1);
    this.ledger.release(call.reserveKey);
    const e = this.entries.get(call.key);
    if (call.state === 'cancelled' || !e || e.call !== call || e.token !== call.token) {
      img?.dispose?.();
      this.pump();
      return;
    }
    e.call = null;
    if (error !== null) {
      const kind: SharedImageFailureKind = /unresolved asset uri/i.test(error)
        ? 'unresolved_uri'
        : /decode/i.test(error)
          ? 'decode'
          : 'loader_error';
      this.attemptFailed(e, kind, error);
      this.pump();
      return;
    }
    if (!img) {
      this.attemptFailed(e, 'empty_or_invalid', `Empty image for ${e.spec.key}`);
      this.pump();
      return;
    }
    const w = img.width();
    const h = img.height();
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      img.dispose?.();
      this.attemptFailed(e, 'empty_or_invalid', `Invalid 0x0 image for ${e.spec.key}`);
      this.pump();
      return;
    }
    const bytes = computeImageMemoryBytes(w, h);
    const deny = this.ledger.commit(e.spec.key, e.spec.category, bytes);
    if (deny !== null) {
      img.dispose?.();
      this.fail(e, 'over_budget', `Decoded ${bytes} B exceeds ${deny} budget for ${e.spec.key}`);
      this.pump();
      return;
    }
    e.image = img;
    e.bytes = bytes;
    e.phase = 'decoded';
    e.failureKind = 'none';
    e.lastError = null;
    this.emit(e);
    this.pump();
  }

  private attemptFailed(e: Entry<T>, kind: SharedImageFailureKind, message: string): void {
    e.lastError = message;
    e.failureKind = kind;
    if (e.attempts < this.maxAttempts && e.refs > 0) {
      const token = e.token;
      const delay = this.delays[Math.max(0, e.attempts - 1)] ?? 0;
      e.phase = 'retry_wait';
      if (e.retryTimer !== null) this.clearTimer(e.retryTimer);
      e.retryTimer = this.setTimer(() => {
        e.retryTimer = null;
        if (this.destroyed || e.token !== token || e.refs === 0) return;
        e.phase = 'queued';
        e.seq = ++this.seq;
        this.pump();
      }, delay);
      this.emit(e);
      return;
    }
    this.fail(e, kind, message);
  }

  private fail(e: Entry<T>, kind: SharedImageFailureKind, message: string): void {
    e.phase = 'terminal';
    e.failureKind = kind;
    e.lastError = message;
    this.emit(e);
  }
}

export function createSharedImageStore<T extends DecodedImageLike>(
  options: SharedImageStoreOptions<T>,
): SharedImageStore<T> {
  return new SharedImageStore<T>(options);
}
