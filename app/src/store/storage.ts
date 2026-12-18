import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PersistStorage, StateStorage, StorageValue } from 'zustand/middleware';
import { GAME_STATE_VERSION } from '../engine/initialState';
import { isLegacySavePayload, validateV3State } from '../engine/migrate';
import { sanitizeGameState } from '../engine/sanitize';
import type {
  FlushResult,
  GameState,
  LoadDataFate,
  LoadFailureKind,
  LoadGateSnapshot,
  SaveCostStats,
} from './types';

const DEFAULT_THROTTLE_MS = 5_000;

export const STORAGE_BACKUP_SUFFIX = ':backup-raw';

function unrefTimer(timer: unknown): void {
  if (
    typeof timer === 'object' &&
    timer !== null &&
    'unref' in timer &&
    typeof (timer as { unref?: unknown }).unref === 'function'
  ) {
    (timer as { unref: () => void }).unref();
  }
}

interface PendingWrite {
  key: string;
  value: string;
}

export type SaveErrorListener = (error: string | null) => void;
export type LoadErrorListener = (error: string | null) => void;

export interface ThrottledStorage extends StateStorage {
  flush: () => Promise<FlushResult>;
  getLastError: () => string | null;
  clearError: () => void;
  setErrorListener: (listener: SaveErrorListener | null) => void;
}

export type LoadGateListener = (gate: LoadGateSnapshot) => void;

export interface GuardedStorageOptions {
  throttleMs?: number;
  /**
   * EXPERIMENT (OFF by default, 96 §5 #2): keep the latest immutable state snapshot in the queue and run
   * `JSON.stringify` only when a physical write or forced flush happens. Never enable without equivalence
   * proof (see `storageRecovery.test.ts`). The 5 s interval is NOT extended.
   */
  deferSerialization?: boolean;
  /** Test hook: monotonic ms clock for confirm latency. */
  now?: () => number;
}

export interface GuardedPersistStorage<S> extends PersistStorage<S> {
  /** Sequence number of the most recently accepted `setItem` (0 = none). */
  getWriteSeq: () => number;
  /** Highest write sequence confirmed on disk. */
  getPersistedSeq: () => number;
  getLoadGate: () => LoadGateSnapshot;
  subscribeLoadGate: (listener: LoadGateListener) => () => void;
  /** Reads the main record from disk (serialized behind the write queue). */
  readDisk: (name: string) => Promise<string | null>;
  getStats: () => SaveCostStats;
  resetStats: () => void;
  /** Immediately commits any pending/failed write and awaits all in-flight writes. */
  flush: () => Promise<FlushResult>;
  /** Unlocks writes ONLY after hydration & migration merge completes without load error. */
  unlockAfterHydration: () => void;
  /** Returns the most recent persistence write error message, or `null` if healthy. */
  getLastError: () => string | null;
  /** Returns the most recent hydration/load error message, or `null` if healthy. */
  getLastLoadError: () => string | null;
  /** Returns true when writes are locked (during hydration/migration or after a failure). */
  isWriteLocked: () => boolean;
  /** Clears the stored persistence write error message. */
  clearError: () => void;
  /** Registers a listener notified whenever a write fails or recovers. */
  setErrorListener: (listener: SaveErrorListener | null) => void;
  /** Registers a listener notified whenever hydration/migration fails or recovers. */
  setLoadErrorListener: (listener: LoadErrorListener | null) => void;
}

/** Strips transient runtime-only fields from a `GameState` before JSON serialization. */
export function stripTransientFieldsForDisk(state: GameState): Omit<
  GameState,
  'offerAdReady' | 'regionDecision' | 'saveError' | 'loadError'
> {
  const {
    offerAdReady: _offerAdReady,
    regionDecision: _regionDecision,
    saveError: _saveError,
    loadError: _loadError,
    ...persisted
  } = state;
  return {
    ...persisted,
    starterPack: {
      ...persisted.starterPack,
      modalVisible: false,
    },
    service: {
      ...persisted.service,
      activeOffer: persisted.service.activeOffer
        ? { ...persisted.service.activeOffer, watching: false }
        : null,
    },
  };
}

/**
 * Low-level throttled string storage over AsyncStorage with a strict sequential write queue.
 */
export function createThrottledAsyncStorage(
  throttleMs: number = DEFAULT_THROTTLE_MS,
): ThrottledStorage {
  let pending: PendingWrite | null = null;
  let failedWrite: PendingWrite | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastWriteAt = 0;
  let lastError: string | null = null;
  let errorListener: SaveErrorListener | null = null;
  let writeChain: Promise<void> = Promise.resolve();

  const reportError = (err: string | null): void => {
    if (lastError !== err) {
      lastError = err;
      errorListener?.(err);
    }
  };

  const enqueueOp = (op: () => Promise<void>): Promise<void> => {
    const next = writeChain.then(op, op);
    writeChain = next.catch(() => {
      // Keep the queue alive even if a single operation fails internally.
    });
    return next;
  };

  const drainPending = (retryFailed: boolean): Promise<void> => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }

    return enqueueOp(async () => {
      if (retryFailed && pending === null && failedWrite !== null) {
        pending = failedWrite;
        failedWrite = null;
      }

      while (pending !== null) {
        const current = pending;
        pending = null;
        lastWriteAt = Date.now();
        try {
          await AsyncStorage.setItem(current.key, current.value);
          failedWrite = null;
          reportError(null);
        } catch (err) {
          if (pending === null) {
            failedWrite = current;
          }
          const message =
            err instanceof Error ? err.message : 'Kayıt yazılamadı';
          reportError(message);
          break;
        }
      }
    });
  };

  return {
    getItem: async (name: string): Promise<string | null> => {
      await writeChain;
      if (pending && pending.key === name) {
        return pending.value;
      }
      return AsyncStorage.getItem(name);
    },

    setItem: (name: string, value: string): void => {
      pending = { key: name, value };
      failedWrite = null;
      const elapsed = Date.now() - lastWriteAt;

      if (elapsed >= throttleMs && timer === null) {
        void drainPending(false);
        return;
      }

      if (timer === null) {
        const waitMs = Math.max(0, throttleMs - elapsed);
        timer = setTimeout(() => {
          timer = null;
          void drainPending(false);
        }, waitMs);
        unrefTimer(timer);
      }
    },

    removeItem: async (name: string): Promise<void> => {
      if (pending && pending.key === name) {
        pending = null;
      }
      if (failedWrite && failedWrite.key === name) {
        failedWrite = null;
      }
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      await enqueueOp(async () => {
        try {
          await AsyncStorage.removeItem(name);
          reportError(null);
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Kayıt silinemedi';
          reportError(message);
        }
      });
    },

    flush: async (): Promise<FlushResult> => {
      await drainPending(true);
      await writeChain;
      return { ok: lastError === null, error: lastError };
    },

    getLastError: (): string | null => lastError,

    clearError: (): void => {
      reportError(null);
    },

    setErrorListener: (listener: SaveErrorListener | null): void => {
      errorListener = listener;
    },
  };
}

// ---------------------------------------------------------------------------
// M1 v4 load pipeline (pure classification)
// ---------------------------------------------------------------------------

export type ClassifiedSave =
  | {
      ok: true;
      envelope: { state: Record<string, unknown>; version?: number };
      legacy: boolean;
    }
  | { ok: false; failure: LoadFailureKind; message: string };

/**
 * Classifies raw disk text. Absence of the key is NOT handled here (that is "new game"); everything
 * else that is not a usable v1/v2/v3 envelope is a distinct failure kind and never a silent new game.
 */
export function classifySaveRaw(raw: string): ClassifiedSave {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      failure: 'corrupt_envelope',
      message: `Kayıt dosyası bozuk: ${err instanceof Error ? err.message : 'JSON okunamadı'}`,
    };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, failure: 'corrupt_envelope', message: 'Kayıt dosyası geçersiz biçimde' };
  }
  const env = parsed as Record<string, unknown>;
  if (!('state' in env) || env.state === undefined) {
    return { ok: false, failure: 'state_missing', message: 'Kayıt dosyasında oyun durumu yok' };
  }
  if (env.state === null) {
    return { ok: false, failure: 'state_null', message: 'Kayıt dosyasında oyun durumu boş (null)' };
  }
  if (typeof env.state !== 'object' || Array.isArray(env.state)) {
    return { ok: false, failure: 'corrupt_envelope', message: 'Kayıt dosyasının oyun durumu geçersiz' };
  }
  const state = env.state as Record<string, unknown>;
  const envVersion = typeof env.version === 'number' ? env.version : undefined;
  const stateVersion = typeof state.version === 'number' ? state.version : undefined;
  if (
    (envVersion !== undefined && envVersion > GAME_STATE_VERSION) ||
    (stateVersion !== undefined && stateVersion > GAME_STATE_VERSION)
  ) {
    return {
      ok: false,
      failure: 'future_version',
      message: 'Kayıt daha yeni bir uygulama sürümüne ait. Uygulamayı güncelleyin; kayıt değiştirilmedi.',
    };
  }
  return { ok: true, envelope: { state, version: envVersion }, legacy: isLegacySavePayload(state) };
}

class LoadFailure extends Error {
  readonly kind: LoadFailureKind;
  fate: LoadDataFate;
  constructor(kind: LoadFailureKind, message: string, fate: LoadDataFate = 'untouched') {
    super(message);
    this.kind = kind;
    this.fate = fate;
  }
}

function buildCandidate(
  cls: Extract<ClassifiedSave, { ok: true }>,
  nowMs: number,
): { json: string; payload: StorageValue<unknown> } {
  if (cls.legacy) {
    const migrated = sanitizeGameState(cls.envelope.state, nowMs);
    const validation = validateV3State(migrated);
    if (!validation.valid) {
      throw new LoadFailure(
        'validation_failed',
        `v3 göç doğrulaması başarısız: ${validation.errors.join(', ')}`,
      );
    }
    const payload: StorageValue<unknown> = {
      state: stripTransientFieldsForDisk(migrated),
      version: GAME_STATE_VERSION,
    };
    return { json: JSON.stringify(payload), payload };
  }
  const sanitized = sanitizeGameState(cls.envelope.state, nowMs);
  const validation = validateV3State(sanitized);
  if (!validation.valid) {
    throw new LoadFailure(
      'validation_failed',
      `Kayıt doğrulaması başarısız: ${validation.errors.join(', ')}`,
    );
  }
  const payload: StorageValue<unknown> = {
    state: cls.envelope.state,
    version: cls.envelope.version ?? GAME_STATE_VERSION,
  };
  return { json: JSON.stringify(payload), payload };
}

const EMPTY_STATS: SaveCostStats = {
  setItemCalls: 0,
  serializations: 0,
  physicalWrites: 0,
  bytesWritten: 0,
  forcedFlushes: 0,
  confirmP95Ms: 0,
};

interface QueuedWrite {
  key: string;
  /** Serialized bytes, or `null` while serialization is deferred (experiment). */
  value: string | null;
  obj: StorageValue<unknown> | null;
  seq: number;
}

function gateOf(
  phase: LoadGateSnapshot['phase'],
  failure: LoadFailureKind,
  message: string | null,
  fate: LoadDataFate,
): LoadGateSnapshot {
  return {
    phase,
    failure,
    message,
    fate,
    tickAllowed: phase === 'ready',
    writeAllowed: phase === 'ready',
    retryable: failure !== 'future_version',
  };
}

/**
 * M1-hardened Guarded Zustand `PersistStorage` adapter over AsyncStorage (73 M1, M1 v4):
 * - One load gate: writes and ticks stay locked from `getItem` until `unlockAfterHydration()`.
 * - Key absence = new game. Corrupt envelope, `state: null`, missing state, future version, failed
 *   validation are distinct failures and never silently become a new game.
 * - Legacy (v1/v2) saves: raw text is preserved under `<key>:backup-raw` (read-back verified) BEFORE
 *   migration, then migrate -> validate -> write -> exact read-back.
 * - A corrupt/missing main record is re-derived from a SOUND raw backup; the backup is never replaced
 *   unless the live main is itself a verified sound legacy payload, and never blindly re-applied over a
 *   main whose write outcome is unknown (the next load re-validates what is actually on disk first).
 * - Every accepted write gets a sequence number; `flush()` reports `persistedSeq` so callers can prove
 *   that the exact version containing their mutation reached disk.
 */
export function createGuardedPersistStorage<S>(
  options: number | GuardedStorageOptions = {},
): GuardedPersistStorage<S> {
  const opts: GuardedStorageOptions =
    typeof options === 'number' ? { throttleMs: options } : options;
  const throttleMs = opts.throttleMs ?? DEFAULT_THROTTLE_MS;
  const deferSerialization = opts.deferSerialization === true;
  const clock = opts.now ?? Date.now;

  let pending: QueuedWrite | null = null;
  let failedWrite: QueuedWrite | null = null;
  let activeFlush: Promise<FlushResult> | null = null;
  let activeFlushTarget: QueuedWrite | null = null;
  let flushSeq = 0;
  let activeFlushToken = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastWriteAt = 0;
  let lastPersistedSerialized: string | null = null;
  let lastSaveError: string | null = null;
  let lastLoadError: string | null = null;
  let writeLocked = false;
  let hydrating = false;
  let saveErrorListener: SaveErrorListener | null = null;
  let loadErrorListener: LoadErrorListener | null = null;
  let writeChain: Promise<void> = Promise.resolve();
  let writeSeq = 0;
  let persistedSeq = 0;
  let gate: LoadGateSnapshot = gateOf('loading', 'none', null, 'untouched');
  const gateListeners = new Set<LoadGateListener>();
  let stats: SaveCostStats = { ...EMPTY_STATS };
  let confirmSamples: number[] = [];

  const isLockedNow = (): boolean => writeLocked || hydrating;

  const setGate = (next: LoadGateSnapshot): void => {
    gate = next;
    for (const l of [...gateListeners]) l(gate);
  };

  const reportSaveError = (err: string | null): void => {
    if (lastSaveError !== err) {
      lastSaveError = err;
      saveErrorListener?.(err);
    }
  };

  const setLoadErrorState = (err: string | null, notify: boolean): void => {
    if (err !== null) {
      writeLocked = true;
      hydrating = false;
      pending = null;
      failedWrite = null;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    }
    const changed = lastLoadError !== err;
    lastLoadError = err;
    if (notify && changed) {
      loadErrorListener?.(err);
    }
  };

  const enqueueOp = (op: () => Promise<void>): Promise<void> => {
    const next = writeChain.then(op, op);
    writeChain = next.catch(() => {
      // Keep queue alive after internal rejections.
    });
    return next;
  };

  const serializeQueued = (w: QueuedWrite): string | null => {
    if (w.value !== null) return w.value;
    try {
      stats.serializations += 1;
      return JSON.stringify(w.obj);
    } catch (err) {
      reportSaveError(err instanceof Error ? err.message : 'Kayıt serileştirilemedi');
      return null;
    }
  };

  const drainPending = (retryFailed: boolean): Promise<void> => {
    if (isLockedNow()) {
      pending = null;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      return writeChain;
    }

    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }

    return enqueueOp(async () => {
      if (retryFailed && pending === null && failedWrite !== null && !isLockedNow()) {
        pending = failedWrite;
        failedWrite = null;
      }

      while (pending !== null && !isLockedNow()) {
        const current: QueuedWrite = pending;
        pending = null;
        const bytes = serializeQueued(current);
        if (bytes === null) {
          failedWrite = null;
          break;
        }
        if (bytes === lastPersistedSerialized && failedWrite === null) {
          // Identical bytes are already on disk (deferred-serialization dedup).
          persistedSeq = Math.max(persistedSeq, current.seq);
          reportSaveError(null);
          continue;
        }
        lastWriteAt = Date.now();
        try {
          await AsyncStorage.setItem(current.key, bytes);
          stats.physicalWrites += 1;
          stats.bytesWritten += bytes.length;
          lastPersistedSerialized = bytes;
          persistedSeq = Math.max(persistedSeq, current.seq);
          failedWrite = null;
          reportSaveError(null);
        } catch (err) {
          if (pending === null) {
            failedWrite = { ...current, value: bytes, obj: null };
          }
          const message = err instanceof Error ? err.message : 'Kayıt yazılamadı';
          reportSaveError(message);
          if (pending === null) break;
        }
      }
    });
  };

  const readMain = async (name: string): Promise<string | null> => {
    try {
      return await AsyncStorage.getItem(name);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Kayıt okunamadı';
      // Preserve the platform message verbatim for read failures.
      throw new LoadFailure('read_error', message);
    }
  };

  const readBackupOrNull = async (key: string): Promise<string | null> => {
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  };

  const probeFate = async (name: string, originalRaw: string | null): Promise<LoadDataFate> => {
    try {
      const now = await AsyncStorage.getItem(name);
      return now === originalRaw ? 'untouched' : 'unknown';
    } catch {
      return 'unknown';
    }
  };

  /** Writes `json` to `name` and proves the exact bytes are readable. Throws a typed failure. */
  const writeMainVerified = async (
    name: string,
    json: string,
    originalMainRaw: string | null,
  ): Promise<void> => {
    try {
      await AsyncStorage.setItem(name, json);
    } catch (err) {
      const fate = await probeFate(name, originalMainRaw);
      const base = err instanceof Error ? err.message : 'bilinmeyen hata';
      throw new LoadFailure(
        'write_failed',
        fate === 'untouched'
          ? `Ana kayıt yazılamadı (${base}). Önceki kayıt değişmedi.`
          : `Ana kayıt yazılamadı (${base}). Diskteki son durum doğrulanamadı.`,
        fate,
      );
    }
    let back: string | null;
    try {
      back = await AsyncStorage.getItem(name);
    } catch (err) {
      throw new LoadFailure(
        'readback_failed',
        `Yazılan kayıt geri okunamadı (${err instanceof Error ? err.message : 'hata'}). Yazmanın sonucu bilinmiyor; sonraki açılışta diskteki kayıt doğrulanacak.`,
        'unknown',
      );
    }
    if (back !== json) {
      throw new LoadFailure(
        'readback_mismatch',
        'Yazılan kayıt geri okumada farklı çıktı. Yazmanın sonucu bilinmiyor; sonraki açılışta diskteki kayıt doğrulanacak.',
        'unknown',
      );
    }
  };

  /** Stores the raw legacy text under the backup key and verifies the exact bytes. */
  const ensureRawBackup = async (name: string, raw: string): Promise<void> => {
    const key = `${name}${STORAGE_BACKUP_SUFFIX}`;
    let existing: string | null;
    try {
      existing = await AsyncStorage.getItem(key);
    } catch (err) {
      throw new LoadFailure(
        'backup_failed',
        `Ham yedek okunamadı (${err instanceof Error ? err.message : 'hata'}). Kayıt değişmedi.`,
      );
    }
    if (existing === raw) return;
    try {
      await AsyncStorage.setItem(key, raw);
      const back = await AsyncStorage.getItem(key);
      if (back !== raw) throw new Error('yedek geri okuma eşleşmedi');
    } catch (err) {
      throw new LoadFailure(
        'backup_failed',
        `Ham yedek yazılamadı (${err instanceof Error ? err.message : 'hata'}). Kayıt değişmedi.`,
      );
    }
  };

  /** Re-derives the main record from a SOUND raw backup. Never touches the backup. */
  const recoverFromBackup = async (
    name: string,
    backupRaw: string,
    originalMainRaw: string | null,
  ): Promise<StorageValue<unknown> | null> => {
    const cls = classifySaveRaw(backupRaw);
    if (!cls.ok) return null;
    let cand: { json: string; payload: StorageValue<unknown> };
    try {
      cand = buildCandidate(cls, Date.now());
    } catch {
      return null;
    }
    await writeMainVerified(name, cand.json, originalMainRaw);
    lastPersistedSerialized = cand.json;
    return cand.payload;
  };

  const loadFromDisk = async (
    name: string,
  ): Promise<{ value: StorageValue<unknown> | null; fate: LoadDataFate }> => {
    const backupKey = `${name}${STORAGE_BACKUP_SUFFIX}`;
    const raw = await readMain(name);

    if (raw === null || raw === undefined) {
      const backupRaw = await readBackupOrNull(backupKey);
      if (backupRaw !== null) {
        const recovered = await recoverFromBackup(name, backupRaw, null);
        if (recovered !== null) return { value: recovered, fate: 'recovered_from_backup' };
      }
      lastPersistedSerialized = null;
      return { value: null, fate: 'untouched' };
    }

    const cls = classifySaveRaw(raw);
    if (!cls.ok) {
      if (cls.failure !== 'future_version') {
        const backupRaw = await readBackupOrNull(backupKey);
        if (backupRaw !== null) {
          const recovered = await recoverFromBackup(name, backupRaw, raw);
          if (recovered !== null) return { value: recovered, fate: 'recovered_from_backup' };
        }
      }
      throw new LoadFailure(cls.failure, cls.message);
    }

    if (cls.legacy) {
      await ensureRawBackup(name, raw);
      const cand = buildCandidate(cls, Date.now());
      await writeMainVerified(name, cand.json, raw);
      lastPersistedSerialized = cand.json;
      return { value: cand.payload, fate: 'migrated' };
    }

    try {
      buildCandidate(cls, Date.now());
    } catch (err) {
      const backupRaw = await readBackupOrNull(backupKey);
      if (backupRaw !== null) {
        const recovered = await recoverFromBackup(name, backupRaw, raw);
        if (recovered !== null) return { value: recovered, fate: 'recovered_from_backup' };
      }
      throw err;
    }
    lastPersistedSerialized = raw;
    return { value: cls.envelope as StorageValue<unknown>, fate: 'untouched' };
  };

  return {
    getItem: async (name: string): Promise<StorageValue<S> | null> => {
      hydrating = true;
      writeLocked = false;
      setGate(gateOf('loading', 'none', null, 'untouched'));
      await writeChain;

      try {
        const { value, fate } = await loadFromDisk(name);
        setLoadErrorState(null, false);
        gate = gateOf('loading', 'none', null, fate);
        return value as StorageValue<S> | null;
      } catch (err) {
        const failure =
          err instanceof LoadFailure
            ? err
            : new LoadFailure(
                'read_error',
                err instanceof Error ? err.message : 'Kayıt yüklenemedi',
              );
        const message =
          failure.kind === 'read_error' ||
          failure.kind === 'corrupt_envelope' ||
          failure.kind === 'future_version' ||
          failure.kind === 'state_null' ||
          failure.kind === 'state_missing'
            ? failure.message
            : `Kayıt göçü başarısız: ${failure.message}`;
        setLoadErrorState(message, true);
        setGate(gateOf('failed', failure.kind, message, failure.fate));
        throw err instanceof Error ? err : new Error(message);
      }
    },

    unlockAfterHydration: (): void => {
      if (lastLoadError === null) {
        hydrating = false;
        writeLocked = false;
        if (gate.phase !== 'ready') {
          setGate(gateOf('ready', 'none', null, gate.fate));
        }
      }
    },

    setItem: (name: string, value: StorageValue<S>): void => {
      if (isLockedNow()) {
        return;
      }
      stats.setItemCalls += 1;

      let serialized: string | null = null;
      if (!deferSerialization) {
        try {
          stats.serializations += 1;
          serialized = JSON.stringify(value);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Kayıt serileştirilemedi';
          reportSaveError(message);
          return;
        }

        if (serialized === lastPersistedSerialized && pending === null && failedWrite === null) {
          writeSeq += 1;
          persistedSeq = writeSeq;
          return;
        }
        if (failedWrite !== null && serialized === failedWrite.value && pending === null) {
          writeSeq += 1;
          failedWrite = { ...failedWrite, seq: writeSeq };
          return;
        }
      }

      writeSeq += 1;
      pending = {
        key: name,
        value: serialized,
        obj: deferSerialization ? (value as StorageValue<unknown>) : null,
        seq: writeSeq,
      };
      failedWrite = null;
      const elapsed = Date.now() - lastWriteAt;

      if (elapsed >= throttleMs && timer === null) {
        void drainPending(false);
        return;
      }

      if (timer === null) {
        const waitMs = Math.max(0, throttleMs - elapsed);
        timer = setTimeout(() => {
          timer = null;
          void drainPending(false);
        }, waitMs);
        unrefTimer(timer);
      }
    },

    removeItem: async (name: string): Promise<void> => {
      if (isLockedNow()) {
        return;
      }
      if (pending && pending.key === name) {
        pending = null;
      }
      if (failedWrite && failedWrite.key === name) {
        failedWrite = null;
      }
      lastPersistedSerialized = null;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      await enqueueOp(async () => {
        try {
          await AsyncStorage.removeItem(name);
          reportSaveError(null);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Kayıt silinemedi';
          reportSaveError(message);
        }
      });
    },

    flush: (): Promise<FlushResult> => {
      if (isLockedNow()) {
        return Promise.resolve({
          ok: false,
          error: lastLoadError ?? 'save_load_error',
          persistedSeq,
        });
      }
      if (activeFlush !== null && pending === activeFlushTarget) {
        return activeFlush;
      }
      const flushToken = ++flushSeq;
      activeFlushToken = flushToken;
      activeFlushTarget = pending;
      const startedAt = clock();
      stats.forcedFlushes += 1;
      const run = (async (): Promise<FlushResult> => {
        try {
          await drainPending(true);
          await writeChain;
          const ok = lastSaveError === null && failedWrite === null;
          confirmSamples.push(clock() - startedAt);
          if (confirmSamples.length > 500) confirmSamples = confirmSamples.slice(-500);
          return { ok, error: ok ? null : lastSaveError, persistedSeq };
        } finally {
          if (activeFlushToken === flushToken) {
            activeFlush = null;
            activeFlushTarget = null;
          }
        }
      })();
      activeFlush = run;
      return run;
    },

    getWriteSeq: (): number => writeSeq,

    getPersistedSeq: (): number => persistedSeq,

    getLoadGate: (): LoadGateSnapshot => gate,

    subscribeLoadGate: (listener: LoadGateListener): (() => void) => {
      gateListeners.add(listener);
      return () => {
        gateListeners.delete(listener);
      };
    },

    readDisk: async (name: string): Promise<string | null> => {
      await writeChain;
      return AsyncStorage.getItem(name);
    },

    getStats: (): SaveCostStats => {
      const sorted = [...confirmSamples].sort((a, b) => a - b);
      const p95 = sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
      return { ...stats, confirmP95Ms: p95 };
    },

    resetStats: (): void => {
      stats = { ...EMPTY_STATS };
      confirmSamples = [];
    },

    getLastError: (): string | null => lastSaveError,

    getLastLoadError: (): string | null => lastLoadError,

    isWriteLocked: (): boolean => isLockedNow(),

    clearError: (): void => {
      reportSaveError(null);
    },

    setErrorListener: (listener: SaveErrorListener | null): void => {
      saveErrorListener = listener;
    },

    setLoadErrorListener: (listener: LoadErrorListener | null): void => {
      loadErrorListener = listener;
    },
  };
}

/** Shared guarded PersistStorage instance used by `useGameStore`. */
export const guardedPersistStorage = createGuardedPersistStorage<unknown>();

/** Immediately flushes any pending or failed save, awaits in-flight writes, and returns `{ ok, error, persistedSeq }`. */
export function flushSave(): Promise<FlushResult> {
  return guardedPersistStorage.flush();
}

/** Returns the last AsyncStorage write error message, or `null` if healthy. */
export function getLastSaveError(): string | null {
  return guardedPersistStorage.getLastError();
}

/** Returns the last AsyncStorage hydration/load error message, or `null` if healthy. */
export function getLastLoadError(): string | null {
  return guardedPersistStorage.getLastLoadError();
}

/** Clears the cached AsyncStorage write error message. */
export function clearLastSaveError(): void {
  guardedPersistStorage.clearError();
}
