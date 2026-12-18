/**
 * Transactional save & migration coordinator (73 M1, 75, 79).
 *
 * Enforces M1 persistence guarantees on the single canonical save key
 * (`STORAGE_KEY = 'sokak-lezzetleri-save-v1'`):
 *  1. Raw backup BEFORE any migration write (idempotent — never overwrites
 *     an existing pre-migration backup on retry).
 *  2. Pure v1/v2 -> v3 candidate migration + strict invariant validation
 *     (cityIndex 0..5 preserved, pendingOffline & claimId intact, monotonic
 *     lastActiveAt, finite non-negative balances, intact tx/analytics queues).
 *  3. Strictly sequential write queue (zero concurrent write races).
 *  4. Mandatory read-back verification after every migration write and
 *     optional read-back verification on critical `flushAndVerifySave()` calls.
 *  5. Fail-safe abort: on read/backup/validation/write/verify failure, keeps
 *     the original save untouched and blocks the game clock until retry passes.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FlushResult } from '../store/types';
import { flushSave, GAME_STATE_VERSION, STORAGE_KEY } from '../store/useGameStore';

export const PRIMARY_SAVE_KEY = STORAGE_KEY;
/** Canonical raw backup key matching Neon-1 API.md §4. */
export const STORAGE_BACKUP_KEY = `${STORAGE_KEY}:backup-raw`;
export const RAW_BACKUP_KEY_SUFFIX = ':backup-raw';

export interface SaveStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem?(key: string): Promise<void>;
}

export interface PersistedEnvelope {
  state: Record<string, unknown>;
  version?: number;
}

export type SaveMigrationStatus =
  | 'fresh'
  | 'up_to_date'
  | 'migrated'
  | 'read_error'
  | 'corrupt'
  | 'backup_failed'
  | 'validation_failed'
  | 'write_failed'
  | 'verify_failed';

export interface SaveBootResult {
  ok: boolean;
  status: SaveMigrationStatus;
  migrated: boolean;
  fromVersion?: number;
  toVersion?: number;
  backupKey?: string;
  error?: string;
}

export interface SaveMigrator {
  (
    persistedState: Record<string, unknown>,
    fromVersion: number,
    nowMs: number,
  ): Record<string, unknown>;
}

export interface CandidateValidator {
  (
    candidate: Record<string, unknown>,
    original: Record<string, unknown>,
    targetVersion: number,
  ): { valid: true } | { valid: false; reason: string };
}

export interface SaveCoordinatorOptions {
  storage?: SaveStorageAdapter;
  saveKey?: string;
  targetVersion?: number;
  migrator?: SaveMigrator;
  validator?: CandidateValidator;
}

export interface VerifiedFlushResult extends FlushResult {
  verified: boolean;
}

/**
 * Deterministic raw backup key.
 * Uses the canonical `STORAGE_BACKUP_KEY` (`sokak-lezzetleri-save-v1:backup-raw`)
 * so Neon-1 storage and Neon-4 coordinator share the exact same raw backup slot.
 */
export function getRawBackupKey(saveKey: string, _fromVersion?: number): string {
  return `${saveKey}${RAW_BACKUP_KEY_SUFFIX}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNonNegative(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Default M1 invariant validator for migrated save candidates.
 * Guarantees balances are finite, cityIndex is never reset/out-of-range,
 * clock never jumps backwards, and pending offline / tx / outbox records survive.
 */
export function defaultValidateMigratedCandidate(
  candidate: Record<string, unknown>,
  original: Record<string, unknown>,
  targetVersion: number,
): { valid: true } | { valid: false; reason: string } {
  if (!isPlainObject(candidate)) {
    return { valid: false, reason: 'candidate_not_object' };
  }
  if (candidate.version !== targetVersion) {
    return { valid: false, reason: 'version_mismatch' };
  }
  for (const field of ['cash', 'runLifetimeCash', 'lifetimeCash', 'diamonds'] as const) {
    if (!isFiniteNonNegative(candidate[field])) {
      return { valid: false, reason: `invalid_${field}` };
    }
  }
  const cityIndex = candidate.cityIndex;
  if (
    typeof cityIndex !== 'number' ||
    !Number.isInteger(cityIndex) ||
    cityIndex < 0 ||
    cityIndex > 5
  ) {
    return { valid: false, reason: 'invalid_city_index' };
  }
  if (
    typeof original.cityIndex === 'number' &&
    Number.isInteger(original.cityIndex) &&
    original.cityIndex >= 0 &&
    original.cityIndex <= 5 &&
    cityIndex !== original.cityIndex
  ) {
    // 79 rule: advanced saves must NEVER be moved back to Istanbul or reset.
    return { valid: false, reason: 'city_index_changed_during_migration' };
  }

  // Monotonic high-water clock must never move backwards during migration.
  if (
    typeof original.lastActiveAt === 'number' &&
    Number.isFinite(original.lastActiveAt) &&
    (typeof candidate.lastActiveAt !== 'number' ||
      !Number.isFinite(candidate.lastActiveAt) ||
      candidate.lastActiveAt < original.lastActiveAt)
  ) {
    return { valid: false, reason: 'last_active_moved_backwards' };
  }

  // Pending offline receivable claimId & amounts must remain intact (73 M1).
  if (isPlainObject(original.pendingOffline)) {
    if (!isPlainObject(candidate.pendingOffline)) {
      return { valid: false, reason: 'pending_offline_lost' };
    }
    const origClaimId = original.pendingOffline.claimId;
    const candClaimId = candidate.pendingOffline.claimId;
    if (typeof origClaimId === 'string' && candClaimId !== origClaimId) {
      return { valid: false, reason: 'pending_offline_claim_id_changed' };
    }
    if (
      typeof original.pendingOffline.baseEarned === 'number' &&
      candidate.pendingOffline.baseEarned !== original.pendingOffline.baseEarned
    ) {
      return { valid: false, reason: 'pending_offline_base_changed' };
    }
    if (
      typeof original.pendingOffline.capSec === 'number' &&
      candidate.pendingOffline.capSec !== original.pendingOffline.capSec
    ) {
      return { valid: false, reason: 'pending_offline_cap_changed' };
    }
  }

  // Claim history, processed tx ids, and outbox analytics must remain arrays and never drop prior ids.
  for (const listField of [
    'claimedOfflineIds',
    'processedTransactionIds',
    'pendingAnalytics',
  ] as const) {
    if (Array.isArray(original[listField])) {
      if (!Array.isArray(candidate[listField])) {
        return { valid: false, reason: `${listField}_not_array` };
      }
      if ((candidate[listField] as unknown[]).length < (original[listField] as unknown[]).length) {
        return { valid: false, reason: `${listField}_truncated` };
      }
    }
  }

  return { valid: true };
}

function parseEnvelope(raw: string): PersistedEnvelope | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed) || !isPlainObject(parsed.state)) {
      return null;
    }
    return {
      state: parsed.state,
      version: typeof parsed.version === 'number' ? parsed.version : undefined,
    };
  } catch {
    return null;
  }
}

export class SafeSaveCoordinator {
  private readonly storage: SaveStorageAdapter;
  private readonly saveKey: string;
  private targetVersion: number;
  private migrator: SaveMigrator | null;
  private readonly validator: CandidateValidator;
  private writeQueue: Promise<void> = Promise.resolve();
  private bootReady = false;
  private lastBootResult: SaveBootResult | null = null;

  constructor(options: SaveCoordinatorOptions = {}) {
    this.storage = options.storage ?? AsyncStorage;
    this.saveKey = options.saveKey ?? PRIMARY_SAVE_KEY;
    this.targetVersion = options.targetVersion ?? GAME_STATE_VERSION;
    this.migrator = options.migrator ?? null;
    this.validator = options.validator ?? defaultValidateMigratedCandidate;
  }

  /** Registers or replaces the pure migrator (e.g. Neon-1's v2->v3 migrator). */
  setMigrator(migrator: SaveMigrator, targetVersion: number): void {
    this.migrator = migrator;
    this.targetVersion = targetVersion;
  }

  isBootReady(): boolean {
    return this.bootReady;
  }

  getLastBootResult(): SaveBootResult | null {
    return this.lastBootResult;
  }

  /** Resets in-memory boot gate (used on retry or in tests). */
  resetBootGate(): void {
    this.bootReady = false;
    this.lastBootResult = null;
  }

  /** Strictly sequential queue ensuring no two storage writes ever interleave. */
  enqueueSequential<T>(op: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(op, op);
    this.writeQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /**
   * Writes `serialized` sequentially to `key` and immediately reads it back
   * to confirm exact byte durability.
   */
  writeAndVerify(
    key: string,
    serialized: string,
  ): Promise<{ ok: true } | { ok: false; stage: 'write' | 'verify'; error: string }> {
    return this.enqueueSequential(async () => {
      try {
        await this.storage.setItem(key, serialized);
      } catch (err) {
        return {
          ok: false as const,
          stage: 'write' as const,
          error: err instanceof Error ? err.message : 'write_failed',
        };
      }

      try {
        const readBack = await this.storage.getItem(key);
        if (readBack !== serialized) {
          return {
            ok: false as const,
            stage: 'verify' as const,
            error: 'readback_mismatch',
          };
        }
      } catch (err) {
        return {
          ok: false as const,
          stage: 'verify' as const,
          error: err instanceof Error ? err.message : 'readback_failed',
        };
      }

      return { ok: true as const };
    });
  }

  /**
   * Executes the full M1 boot protocol on `saveKey`:
   *  read raw -> parse -> raw backup (if older version) -> migrate -> validate ->
   *  sequential write -> read-back verify.
   *
   * Safe to call multiple times (idempotent); never double-migrates an already
   * migrated save and never overwrites an existing raw backup on retry.
   */
  async prepareBeforeClock(nowMs: number = Date.now()): Promise<SaveBootResult> {
    // Wait for any previously queued writes before inspecting disk.
    await this.writeQueue;

    let raw: string | null;
    try {
      raw = await this.storage.getItem(this.saveKey);
    } catch (err) {
      const res: SaveBootResult = {
        ok: false,
        status: 'read_error',
        migrated: false,
        error: err instanceof Error ? err.message : 'save_read_failed',
      };
      this.bootReady = false;
      this.lastBootResult = res;
      return res;
    }

    if (raw === null || raw === undefined) {
      const res: SaveBootResult = {
        ok: true,
        status: 'fresh',
        migrated: false,
        toVersion: this.targetVersion,
      };
      this.bootReady = true;
      this.lastBootResult = res;
      return res;
    }

    const envelope = parseEnvelope(raw);
    if (!envelope) {
      const res: SaveBootResult = {
        ok: false,
        status: 'corrupt',
        migrated: false,
        error: 'save_json_corrupt',
      };
      this.bootReady = false;
      this.lastBootResult = res;
      return res;
    }

    const fromVersion =
      typeof envelope.version === 'number'
        ? envelope.version
        : typeof envelope.state.version === 'number'
          ? envelope.state.version
          : 1;

    // Already at or above targetVersion -> validate and succeed without touching disk.
    if (fromVersion >= this.targetVersion) {
      const check = this.validator(envelope.state, envelope.state, fromVersion);
      if (!check.valid) {
        const res: SaveBootResult = {
          ok: false,
          status: 'validation_failed',
          migrated: false,
          fromVersion,
          toVersion: this.targetVersion,
          error: check.reason,
        };
        this.bootReady = false;
        this.lastBootResult = res;
        return res;
      }
      const res: SaveBootResult = {
        ok: true,
        status: 'up_to_date',
        migrated: false,
        fromVersion,
        toVersion: fromVersion,
      };
      this.bootReady = true;
      this.lastBootResult = res;
      return res;
    }

    // Older schema version requires raw backup BEFORE migration.
    const backupKey = getRawBackupKey(this.saveKey, fromVersion);
    try {
      const existingBackup = await this.storage.getItem(backupKey);
      if (existingBackup === null || existingBackup === undefined) {
        const backupWrite = await this.writeAndVerify(backupKey, raw);
        if (!backupWrite.ok) {
          const res: SaveBootResult = {
            ok: false,
            status: 'backup_failed',
            migrated: false,
            fromVersion,
            toVersion: this.targetVersion,
            backupKey,
            error: backupWrite.error,
          };
          this.bootReady = false;
          this.lastBootResult = res;
          return res;
        }
      }
    } catch (err) {
      const res: SaveBootResult = {
        ok: false,
        status: 'backup_failed',
        migrated: false,
        fromVersion,
        toVersion: this.targetVersion,
        backupKey,
        error: err instanceof Error ? err.message : 'backup_read_failed',
      };
      this.bootReady = false;
      this.lastBootResult = res;
      return res;
    }

    if (!this.migrator) {
      // No external migrator registered (e.g. store's own migrate handles v1->v2):
      // raw backup is safely persisted; allow store hydration to complete migration.
      const res: SaveBootResult = {
        ok: true,
        status: 'up_to_date',
        migrated: false,
        fromVersion,
        toVersion: this.targetVersion,
        backupKey,
      };
      this.bootReady = true;
      this.lastBootResult = res;
      return res;
    }

    let candidate: Record<string, unknown>;
    try {
      candidate = this.migrator(envelope.state, fromVersion, nowMs);
    } catch (err) {
      const res: SaveBootResult = {
        ok: false,
        status: 'validation_failed',
        migrated: false,
        fromVersion,
        toVersion: this.targetVersion,
        backupKey,
        error: err instanceof Error ? err.message : 'migration_threw',
      };
      this.bootReady = false;
      this.lastBootResult = res;
      return res;
    }

    const validation = this.validator(candidate, envelope.state, this.targetVersion);
    if (!validation.valid) {
      const res: SaveBootResult = {
        ok: false,
        status: 'validation_failed',
        migrated: false,
        fromVersion,
        toVersion: this.targetVersion,
        backupKey,
        error: validation.reason,
      };
      this.bootReady = false;
      this.lastBootResult = res;
      return res;
    }

    let serialized: string;
    try {
      serialized = JSON.stringify({
        state: candidate,
        version: this.targetVersion,
      });
    } catch (err) {
      const res: SaveBootResult = {
        ok: false,
        status: 'validation_failed',
        migrated: false,
        fromVersion,
        toVersion: this.targetVersion,
        backupKey,
        error: err instanceof Error ? err.message : 'serialize_failed',
      };
      this.bootReady = false;
      this.lastBootResult = res;
      return res;
    }

    const commit = await this.writeAndVerify(this.saveKey, serialized);
    if (!commit.ok) {
      const res: SaveBootResult = {
        ok: false,
        status: commit.stage === 'write' ? 'write_failed' : 'verify_failed',
        migrated: false,
        fromVersion,
        toVersion: this.targetVersion,
        backupKey,
        error: commit.error,
      };
      this.bootReady = false;
      this.lastBootResult = res;
      return res;
    }

    const res: SaveBootResult = {
      ok: true,
      status: 'migrated',
      migrated: true,
      fromVersion,
      toVersion: this.targetVersion,
      backupKey,
    };
    this.bootReady = true;
    this.lastBootResult = res;
    return res;
  }

  /**
   * Restores the untouched raw backup for `fromVersion` back onto `saveKey`
   * (verified with read-back). Useful for manual/automated recovery.
   */
  async restoreFromRawBackup(fromVersion: number): Promise<boolean> {
    const backupKey = getRawBackupKey(this.saveKey, fromVersion);
    const rawBackup = await this.storage.getItem(backupKey);
    if (!rawBackup) return false;
    const res = await this.writeAndVerify(this.saveKey, rawBackup);
    return res.ok;
  }
}

/** Shared singleton coordinator bound to the canonical game save key. */
export const saveCoordinator = new SafeSaveCoordinator();

/**
 * Flushes the Zustand game store via `flushSave()` and optionally performs a
 * read-back sanity check on `PRIMARY_SAVE_KEY` to guarantee disk durability.
 */
export async function flushAndVerifySave(options?: {
  verifyReadBack?: boolean;
  storage?: SaveStorageAdapter;
}): Promise<VerifiedFlushResult> {
  const flush = await flushSave();
  if (!flush.ok) {
    return { ok: false, verified: false, error: flush.error };
  }
  if (!options?.verifyReadBack) {
    return { ok: true, verified: true, error: null };
  }

  const storage = options.storage ?? AsyncStorage;
  try {
    const raw = await storage.getItem(PRIMARY_SAVE_KEY);
    if (!raw) {
      return { ok: false, verified: false, error: 'readback_empty' };
    }
    const parsed = parseEnvelope(raw);
    if (!parsed) {
      return { ok: false, verified: false, error: 'readback_corrupt' };
    }
    return { ok: true, verified: true, error: null };
  } catch (err) {
    return {
      ok: false,
      verified: false,
      error: err instanceof Error ? err.message : 'readback_failed',
    };
  }
}
