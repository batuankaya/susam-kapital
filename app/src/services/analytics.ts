/**
 * Local analytics for playtests (PLAN.md §6). Keeps an event log plus
 * aggregates that survive the event cap, and exports one JSON per install.
 *
 * - Retention is classic day-N (Sensor Tower style): D1 = active on exactly the
 *   calendar day after install, D7 = active on exactly the 7th day.
 * - Active play time is measured with a monotonic clock, credited every 15 s
 *   (so a force-quit loses at most 15 s) and split at local midnight.
 * - Every event carries install_id, event_id, session_id, day_n, build,
 *   balance_version, active_sec and is_test.
 * - The first purchase and daily totals live in `meta`, not only in events,
 *   so the 3,000-event cap can never erase them.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BALANCE_VERSION, BUILD } from './buildInfo';
import type {
  AnalyticsEventName,
  AnalyticsEventProps,
  AnalyticsEventRecord,
  IAnalyticsService,
  RetentionSummary,
} from './types';

const EVENTS_KEY = 'analytics.events.v2';
const META_KEY = 'analytics.meta.v2';
const MAX_EVENTS = 3000;
const SAVE_DELAY_MS = 3000;
const CHECKPOINT_MS = 15_000;

/**
 * Privacy guard (75 §Kasa kararı: "Tam yaş ve konum toplama").
 * Any forbidden exact-age or exact-geolocation prop key is stripped before persistence/export.
 */
const FORBIDDEN_PII_KEYS = new Set([
  'age',
  'exact_age',
  'user_age',
  'birth_date',
  'birthdate',
  'dob',
  'latitude',
  'longitude',
  'lat',
  'lng',
  'gps',
  'geolocation',
  'coordinates',
  'exact_location',
  'ip',
  'ip_address',
]);

const IMMEDIATE_SAVE_EVENTS = new Set<AnalyticsEventName>([
  'purchase_completed',
  'crate_open',
  'crate_blocked',
  'city_traveled',
  'second_tour_started',
  'mastery_reset',
  'migration_v2_to_v3_completed',
  'save_migrated',
  'save_migration_failed',
]);

function sanitizeProps(props?: AnalyticsEventProps): AnalyticsEventProps | undefined {
  if (!props) return undefined;
  let dirty = false;
  for (const k of Object.keys(props)) {
    if (FORBIDDEN_PII_KEYS.has(k.toLowerCase())) {
      dirty = true;
      break;
    }
  }
  if (!dirty) return props;
  const cleaned: AnalyticsEventProps = {};
  for (const [k, v] of Object.entries(props)) {
    if (!FORBIDDEN_PII_KEYS.has(k.toLowerCase())) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

interface FirstPurchase {
  at: number;
  activeSec: number;
  dayN: number;
  productId: string | null;
  transactionId: string | null;
}

interface Meta {
  schema: 2;
  installId: string;
  firstSeenAt: number;
  /** Minutes east of UTC on the install day; day boundaries use local time. */
  firstSeenTzOffsetMin: number;
  activeDays: string[];
  sessions: number;
  sessionsByDay: Record<string, number>;
  playSecByDay: Record<string, number>;
  countsByDay: Record<string, Partial<Record<AnalyticsEventName, number>>>;
  totalActiveSec: number;
  firstPurchase: FirstPurchase | null;
  adOffersShown: number;
  adOffersAccepted: number;
  isTest: boolean;
  /** Ids of externally queued events already recorded (dedupe for store-queued events). */
  seenExternalIds: string[];
}

/** Local calendar date (YYYY-MM-DD) for an epoch ms. */
export function localDate(ms: number): string {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Convenience helper returning today's local calendar date (`YYYY-MM-DD`). */
export function getTodayLocalDate(nowMs: number = Date.now()): string {
  return localDate(nowMs);
}

function dayIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Next local midnight after `ms`. */
function nextMidnight(ms: number): number {
  const d = new Date(ms);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

function randomId(): string {
  const a = Math.random().toString(36).slice(2, 10);
  const b = Date.now().toString(36);
  const c = Math.random().toString(36).slice(2, 10);
  return `${b}-${a}-${c}`;
}

function monoNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function newMeta(now: number): Meta {
  return {
    schema: 2,
    installId: randomId(),
    firstSeenAt: now,
    firstSeenTzOffsetMin: -new Date(now).getTimezoneOffset(),
    activeDays: [],
    sessions: 0,
    sessionsByDay: {},
    playSecByDay: {},
    countsByDay: {},
    totalActiveSec: 0,
    firstPurchase: null,
    adOffersShown: 0,
    adOffersAccepted: 0,
    isTest: false,
    seenExternalIds: [],
  };
}

type Pending = { name: AnalyticsEventName; props?: AnalyticsEventProps; at: number; mono: number };

class LocalAnalytics implements IAnalyticsService {
  private events: AnalyticsEventRecord[] = [];
  private meta: Meta = newMeta(Date.now());
  private loaded = false;
  private ready: Promise<void> | null = null;
  private pending: Pending[] = [];

  private sessionId: string | null = null;
  /** Monotonic + wall clock of the last time active seconds were credited. */
  private lastCreditMono = 0;
  private checkpointTimer: ReturnType<typeof setInterval> | null = null;
  /** Reasons active-time counting is paused (ad, debug, inactive). */
  private pauses = new Set<string>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<boolean> = Promise.resolve(true);
  private counter = 0;

  /**
   * Loads meta and events separately (Astra M1 P0):
   *  - a storage READ failure is treated as transient: nothing is written, the
   *    game keeps running, and the next init() call retries — so a flaky read
   *    can never mint a new install_id over the real one;
   *  - a corrupt events blob only drops the events (meta, i.e. install_id and
   *    first-seen date, survives);
   *  - a corrupt meta blob is backed up under a separate key before a new
   *    meta is created, so the raw data can still be recovered from an export.
   */
  init(): Promise<void> {
    if (!this.ready) {
      this.ready = (async () => {
        let rawMeta: string | null;
        let rawEvents: string | null;
        try {
          rawMeta = await AsyncStorage.getItem(META_KEY);
          rawEvents = await AsyncStorage.getItem(EVENTS_KEY);
        } catch (e) {
          this.ready = null; // retry on next call; keep buffering events
          if (__DEV__) console.warn('[analytics] read failed, will retry', e);
          return;
        }
        if (rawMeta) {
          try {
            const parsed = JSON.parse(rawMeta);
            if (parsed && typeof parsed === 'object' && typeof parsed.installId === 'string') {
              this.meta = { ...newMeta(Date.now()), ...parsed };
            } else {
              throw new Error('meta shape');
            }
          } catch {
            await AsyncStorage.setItem(`${META_KEY}.corrupt.${Date.now()}`, rawMeta).catch(() => {});
            this.meta = newMeta(Date.now());
          }
        }
        if (rawEvents) {
          try {
            const parsed = JSON.parse(rawEvents);
            if (Array.isArray(parsed)) this.events = parsed;
          } catch {
            this.events = [];
          }
        }
        this.loaded = true;
        const queued = this.pending;
        this.pending = [];
        for (const p of queued) this.record(p.name, p.props, p.at);
        if (queued.length || !this.meta.activeDays.length) this.scheduleSave(0);
      })();
    }
    return this.ready;
  }

  // ---------------------------------------------------------------- sessions

  async startSession(): Promise<string> {
    await this.init();
    if (this.sessionId) return this.sessionId; // idempotent
    if (!this.loaded) {
      // Storage unreadable right now: run without persisting; retry next session.
      this.sessionId = `s_${Date.now().toString(36)}_unsaved`;
      this.lastCreditMono = monoNow();
      return this.sessionId;
    }
    const now = Date.now();
    this.sessionId = `s_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.lastCreditMono = monoNow();
    this.meta.sessions += 1;
    const today = localDate(now);
    this.meta.sessionsByDay[today] = (this.meta.sessionsByDay[today] ?? 0) + 1;
    this.markActiveDay(now);
    this.record('session_start', { session_number: this.meta.sessions });
    if (this.checkpointTimer) clearInterval(this.checkpointTimer);
    this.checkpointTimer = setInterval(() => {
      this.creditActiveTime();
      void this.save();
    }, CHECKPOINT_MS);
    await this.save();
    return this.sessionId;
  }

  async endSession(): Promise<void> {
    if (!this.sessionId) return;
    const sec = this.creditActiveTime();
    this.record('session_end', { credited_tail_sec: Math.round(sec) });
    if (this.checkpointTimer) clearInterval(this.checkpointTimer);
    this.checkpointTimer = null;
    this.sessionId = null;
    await this.save();
  }

  /** Records the first activity on a new local calendar day exactly once. */
  private markActiveDay(now: number) {
    const day = localDate(now);
    if (this.meta.activeDays.includes(day)) return;
    this.meta.activeDays.push(day);
    const dayN = this.dayN(now);
    if (dayN > 0) this.record('retention_day', { day_n: dayN });
  }

  /**
   * Adds monotonic active seconds since the last credit to the per-day
   * buckets, splitting at local midnight. Returns the seconds credited.
   */
  private creditActiveTime(): number {
    if (!this.sessionId) return 0;
    const mono = monoNow();
    const now = Date.now();
    let sec = Math.max(0, (mono - this.lastCreditMono) / 1000);
    // Guard against a stalled JS thread being credited as hours of play.
    sec = Math.min(sec, (CHECKPOINT_MS / 1000) * 4);
    this.lastCreditMono = mono;
    if (this.pauses.size > 0) return 0; // ads, debug panel, inactive: not play time
    if (sec <= 0) return 0;
    let start = now - sec * 1000;
    let remaining = sec;
    while (remaining > 0) {
      const boundary = nextMidnight(start);
      const chunk = Math.min(remaining, Math.max(0, (boundary - start) / 1000));
      const day = localDate(start);
      if (chunk > 0) {
        this.meta.playSecByDay[day] = (this.meta.playSecByDay[day] ?? 0) + chunk;
        this.markActiveDay(start); // any day with real play time is an active day
      }
      remaining -= chunk;
      start = boundary;
    }
    this.meta.totalActiveSec += sec;
    return sec;
  }

  private liveSec(): number {
    if (!this.sessionId || this.pauses.size > 0) return 0;
    return Math.max(0, (monoNow() - this.lastCreditMono) / 1000);
  }

  /** Stop counting active play time (ad playing, debug panel open, app inactive). */
  pauseActive(reason: string): void {
    if (this.pauses.has(reason)) return;
    this.creditActiveTime(); // credit play time up to now first
    this.pauses.add(reason);
  }

  resumeActive(reason: string): void {
    if (!this.pauses.has(reason)) return;
    this.creditActiveTime(); // discards the paused interval
    this.pauses.delete(reason);
  }

  /**
   * Records an event queued elsewhere (e.g. by the store together with a
   * purchase grant) exactly once, keyed by its id. Returns true if recorded
   * (in memory). The caller must still `await flush()` and only ack the
   * store's queue when that resolves true; if the write fails, the event stays
   * in memory and a later flush writes it (the store keeps it queued meanwhile).
   */
  trackExternal(id: string, name: AnalyticsEventName, props?: AnalyticsEventProps): boolean {
    if (!this.loaded) return false; // caller keeps it queued and retries
    if (this.meta.seenExternalIds.includes(id)) return true;
    this.meta.seenExternalIds.push(id);
    if (this.meta.seenExternalIds.length > 500) this.meta.seenExternalIds.splice(0, 100);
    this.record(name, { ...props, external_id: id });
    this.scheduleSave(0);
    return true;
  }

  /** Writes everything recorded so far. Resolves true only if it reached storage. */
  flush(): Promise<boolean> {
    return this.save();
  }

  private dayN(now: number): number {
    return dayIndex(localDate(now)) - dayIndex(localDate(this.meta.firstSeenAt));
  }

  // ------------------------------------------------------------------ events

  track(event: AnalyticsEventName, props?: AnalyticsEventProps): void {
    const now = Date.now();
    if (!this.loaded) {
      this.pending.push({ name: event, props, at: now, mono: monoNow() });
      void this.init();
      return;
    }
    this.record(event, props, now);
    this.scheduleSave(IMMEDIATE_SAVE_EVENTS.has(event) ? 0 : SAVE_DELAY_MS);
  }

  private record(name: AnalyticsEventName, props: AnalyticsEventProps | undefined, at = Date.now()) {
    if (name === 'ad_offer_shown') this.meta.adOffersShown += 1;
    if (name === 'ad_offer_accepted') this.meta.adOffersAccepted += 1;
    if (name === 'purchase_completed' && !this.meta.firstPurchase) {
      this.meta.firstPurchase = {
        at,
        activeSec: Math.round(this.meta.totalActiveSec + this.liveSec()),
        dayN: this.dayN(at),
        productId: typeof props?.product_id === 'string' ? props.product_id : null,
        transactionId: typeof props?.transaction_id === 'string' ? props.transaction_id : null,
      };
      this.push('first_purchase', at, props);
    }
    this.push(name, at, props);
  }

  private push(name: AnalyticsEventName, at: number, props?: AnalyticsEventProps) {
    this.counter += 1;
    const safeProps = sanitizeProps(props);
    const day = localDate(at);
    const counts = (this.meta.countsByDay[day] ??= {});
    counts[name] = (counts[name] ?? 0) + 1;
    this.events.push({
      id: `${this.meta.installId.slice(0, 8)}-${at.toString(36)}-${this.counter}`,
      name,
      timestamp: at,
      sessionId: this.sessionId ?? 'none',
      props: {
        ...safeProps,
        install_id: this.meta.installId,
        day_n: this.dayN(at),
        build: BUILD,
        balance_version: BALANCE_VERSION,
        active_sec: Math.round(this.meta.totalActiveSec + this.liveSec()),
        is_test: this.meta.isTest,
      },
    });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  // ----------------------------------------------------------------- storage

  private scheduleSave(delayMs: number) {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.save();
    }, delayMs);
  }

  /** Serialised writes: a save never races an earlier one. Resolves true when written. */
  private save(): Promise<boolean> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.loaded) return Promise.resolve(false);
    const events = JSON.stringify(this.events);
    const meta = JSON.stringify(this.meta);
    this.saving = this.saving
      .catch(() => false)
      .then(() =>
        AsyncStorage.multiSet([
          [EVENTS_KEY, events],
          [META_KEY, meta],
        ]),
      )
      .then(
        () => true,
        (e) => {
          if (__DEV__) console.warn('[analytics] save failed', e);
          return false;
        },
      );
    return this.saving;
  }

  // ------------------------------------------------------------------ public

  async setTestMode(isTest: boolean): Promise<void> {
    await this.init();
    this.meta.isTest = isTest;
    await this.save();
  }

  isTestMode(): boolean {
    return this.meta.isTest;
  }

  async getEvents(): Promise<AnalyticsEventRecord[]> {
    await this.init();
    return [...this.events];
  }

  async getRetentionSummary(): Promise<RetentionSummary> {
    await this.init();
    const now = Date.now();
    const firstIdx = dayIndex(localDate(this.meta.firstSeenAt));
    const dayNs = new Set(this.meta.activeDays.map((d) => dayIndex(d) - firstIdx));
    const total = this.meta.totalActiveSec + this.liveSec();
    const today = localDate(now);
    return {
      firstSeenDate: localDate(this.meta.firstSeenAt),
      daysSinceInstall: this.dayN(now),
      activeDays: [...this.meta.activeDays].sort(),
      d1Retained: dayNs.has(1),
      d7Retained: dayNs.has(7),
      totalSessions: this.meta.sessions,
      totalPlayTimeSec: Math.round(total),
      avgSessionDurationSec: Math.round(total / Math.max(1, this.meta.sessions)),
      todayPlayTimeSec: Math.round((this.meta.playSecByDay[today] ?? 0) + this.liveSec()),
      hasPurchased: this.meta.firstPurchase !== null,
      firstPurchaseAtSec: this.meta.firstPurchase?.activeSec ?? null,
      adOffersShown: this.meta.adOffersShown,
      adOffersAccepted: this.meta.adOffersAccepted,
    };
  }

  async exportJSON(): Promise<string> {
    await this.init();
    this.creditActiveTime();
    const summary = await this.getRetentionSummary();
    return JSON.stringify(
      {
        format: 'susam-kapital-playtest-v2',
        exportedAt: new Date().toISOString(),
        install_id: this.meta.installId,
        build: BUILD,
        balance_version: BALANCE_VERSION,
        is_test: this.meta.isTest,
        first_seen_tz_offset_min: this.meta.firstSeenTzOffsetMin,
        summary,
        daily: {
          activeDays: this.meta.activeDays,
          playSecByDay: this.meta.playSecByDay,
          sessionsByDay: this.meta.sessionsByDay,
          countsByDay: this.meta.countsByDay,
        },
        firstPurchase: this.meta.firstPurchase,
        events: this.events,
      },
      null,
      2,
    );
  }

  async clear(): Promise<void> {
    await this.init();
    const wasInSession = this.sessionId !== null;
    if (this.checkpointTimer) clearInterval(this.checkpointTimer);
    this.checkpointTimer = null;
    this.sessionId = null;
    this.events = [];
    this.meta = newMeta(Date.now());
    this.counter = 0;
    await this.saving.catch(() => false);
    await AsyncStorage.multiRemove([EVENTS_KEY, META_KEY]);
    if (wasInSession) await this.startSession();
  }
}

export const analytics = new LocalAnalytics();
