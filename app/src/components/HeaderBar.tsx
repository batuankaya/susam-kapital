import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatCurrency, formatDuration, formatMultiplier, formatDiamonds } from '../engine/format';
import { colors, radius, shadow } from './theme';
import { Button, haptic, Sheet, useReducedMotion } from './ui';
import { CoinIcon, DiamondIcon, GearIcon, TargetIcon } from './Icons';
import { setDiamondTargetRect } from './uiEvents';
import {
  computeAggregatedBonuses,
  getCompletedRecipeCount,
  getTur3City,
  useTur3Snapshot, useTur3Selection,
} from './tur3Contract';

const CASH_TWEEN_MS = 180;
const CASH_BATCH_MS = 200;

/**
 * Isolated cash readout with 180 ms numeric transition and 200 ms serial-income batching (66 §4.1).
 * Snaps immediately on initial mount, offline claim, move reset, downward spend, or Reduce Motion.
 */
const AnimatedCashText = memo(function AnimatedCashText({
  cash,
  resetEpoch,
  hasPendingOffline,
  compact,
  reducedMotion,
}: {
  cash: number;
  resetEpoch: number;
  hasPendingOffline: boolean;
  compact?: boolean;
  reducedMotion: boolean;
}) {
  const [text, setText] = useState(() => formatCurrency(cash));
  const displayedRef = useRef(cash);
  const targetRef = useRef(cash);
  const prevEpochRef = useRef(resetEpoch);
  const prevOfflineRef = useRef(hasPendingOffline);
  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFlushAtRef = useRef(0);

  const stopTimers = useCallback(() => {
    if (batchTimerRef.current) {
      clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const snapTo = useCallback(
    (value: number) => {
      stopTimers();
      displayedRef.current = value;
      targetRef.current = value;
      const formatted = formatCurrency(value);
      setText((prev) => (prev === formatted ? prev : formatted));
    },
    [stopTimers],
  );

  const startTween = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const from = displayedRef.current;
    const to = targetRef.current;
    if (Math.abs(to - from) < 0.01) {
      snapTo(to);
      return;
    }
    const startMs = Date.now();
    const step = () => {
      const elapsed = Date.now() - startMs;
      const t = Math.min(1, elapsed / CASH_TWEEN_MS);
      const eased = 1 - Math.pow(1 - t, 2);
      const cur = from + (to - from) * eased;
      displayedRef.current = cur;
      const formatted = formatCurrency(cur);
      setText((prev) => (prev === formatted ? prev : formatted));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        displayedRef.current = to;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, [snapTo]);

  useEffect(() => {
    targetRef.current = cash;
    const epochChanged = prevEpochRef.current !== resetEpoch;
    const offlineJustClaimed = prevOfflineRef.current && !hasPendingOffline;
    prevEpochRef.current = resetEpoch;
    prevOfflineRef.current = hasPendingOffline;

    if (reducedMotion || epochChanged || offlineJustClaimed || cash === 0) {
      snapTo(cash);
      return;
    }

    if (cash < displayedRef.current) {
      snapTo(cash);
      return;
    }

    const now = Date.now();
    if (now - lastFlushAtRef.current >= CASH_BATCH_MS && !batchTimerRef.current) {
      lastFlushAtRef.current = now;
      startTween();
    } else if (!batchTimerRef.current) {
      const wait = Math.max(16, CASH_BATCH_MS - (now - lastFlushAtRef.current));
      batchTimerRef.current = setTimeout(() => {
        batchTimerRef.current = null;
        lastFlushAtRef.current = Date.now();
        startTween();
      }, wait);
    }
  }, [cash, resetEpoch, hasPendingOffline, reducedMotion, snapTo, startTween]);

  useEffect(() => stopTimers, [stopTimers]);

  return (
    <Text
      style={[styles.cashText, compact && styles.cashTextCompact]}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
    >
      {text}
    </Text>
  );
});

function CashSummarySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const snap = useTur3Snapshot();
  if (!visible) return null;

  const bonuses = computeAggregatedBonuses(snap);
  const exactCash = Math.floor(snap.cash).toLocaleString('tr-TR');
  const city = getTur3City(snap.cityIndex);

  return (
    <Sheet visible onClose={onClose}>
      <Text style={styles.modalTitle}>Kasa Özeti</Text>
      <Text style={styles.modalCash} accessibilityLabel={`${exactCash} Türk Lirası`}>
        ₺{exactCash}
      </Text>
      <View style={styles.modalRow}>
        <Text style={styles.modalLabel}>Konum & Tur</Text>
        <Text style={styles.modalVal}>
          {city.shortName} · Tur {snap.tour}
        </Text>
      </View>
      <View style={styles.modalRow}>
        <Text style={styles.modalLabel}>Tahmini gelir hızı (R)</Text>
        <Text style={styles.modalVal}>
          {snap.liveR > 0 ? `${formatCurrency(snap.liveR)}/sn` : '₺0/sn'}
        </Text>
      </View>
      <View style={styles.modalRow}>
        <Text style={styles.modalLabel}>Kalıcı gelir hızı</Text>
        <Text style={styles.modalVal}>{formatCurrency(snap.permanentR)}/sn</Text>
      </View>
      {snap.adBoostRemainingSec > 0 ? (
        <View style={styles.modalRow}>
          <Text style={styles.modalLabel}>Süreli ×2 desteği</Text>
          <Text style={[styles.modalVal, { color: colors.success }]}>
            {formatDuration(snap.adBoostRemainingSec)} kaldı
          </Text>
        </View>
      ) : null}
      <View style={styles.modalRow}>
        <Text style={styles.modalLabel}>Perfect şansı (×3)</Text>
        <Text style={styles.modalVal}>%{Math.round(bonuses.perfectChance * 100)}</Text>
      </View>
      {snap.legacyFameMultiplier > 1 ? (
        <View style={styles.modalRow}>
          <Text style={styles.modalLabel}>Eski kayıt çarpanı</Text>
          <Text style={styles.modalVal}>{formatMultiplier(snap.legacyFameMultiplier)}</Text>
        </View>
      ) : null}
      <Text style={styles.modalHint}>
        Gelir yalnızca masaya gerçek teslimatta ve bahşiş tahsilinde kasaya girer.
      </Text>
      <Button label="Tamam" onPress={onClose} style={{ marginTop: 14 }} />
    </Sheet>
  );
}

export interface HeaderBarProps {
  onOpenSettings: () => void;
  onOpenShopDiamonds: () => void;
  /** Opens Dünya screen (kept named `onOpenPrestige` as optional alias for v2 App.tsx compatibility). */
  onOpenPrestige?: () => void;
  onOpenWorld?: () => void;
  /** Opens HUD Quests sheet (73: Görevler HUD'dan açılır). */
  onOpenQuests?: () => void;
  questClaimable?: boolean;
  compact?: boolean;
}

export function HeaderBar({
  onOpenSettings,
  onOpenShopDiamonds,
  onOpenPrestige,
  onOpenWorld,
  onOpenQuests,
  questClaimable,
  compact,
}: HeaderBarProps) {
  const snap = useTur3Selection(s => ({
    cash: s.cash, diamonds: s.diamonds, tour: s.tour, cityIndex: s.cityIndex,
    liveR: s.liveR, serviceStarted: s.serviceStarted, totalMoves: s.totalMoves,
    pendingOffline: s.pendingOffline, completed: getCompletedRecipeCount(s), size: s.restaurantSize ?? 6,
  }));
  const [cashInfoOpen, setCashInfoOpen] = useState(false);

  const city = getTur3City(snap.cityIndex);
  const completedCount = snap.completed;
  const reducedMotion = useReducedMotion();
  const handleOpenWorld = onOpenWorld ?? onOpenPrestige ?? (() => {});

  const [badgeScale] = useState(() => new Animated.Value(1));
  const prevCompleted = useRef(completedCount);
  useEffect(() => {
    const prev = prevCompleted.current;
    prevCompleted.current = completedCount;
    if (completedCount > prev && !reducedMotion) {
      badgeScale.setValue(1.2);
      Animated.timing(badgeScale, { toValue: 1, duration: 280, useNativeDriver: true }).start();
    }
  }, [completedCount, reducedMotion, badgeScale]);

  const diamondRef = useRef<React.ComponentRef<typeof View>>(null);
  const measureDiamondTarget = useCallback(() => {
    diamondRef.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        setDiamondTargetRect({ x, y, width, height });
      }
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(measureDiamondTarget, 120);
    return () => clearTimeout(timer);
  }, [measureDiamondTarget]);

  const cpsDisplay =
    snap.liveR > 0 ? `${formatCurrency(snap.liveR)}/sn` : snap.serviceStarted ? '₺0/sn' : 'Hazır';

  return (
    <View style={[styles.row, compact && styles.rowCompact]}>
      {/* 1. Cash + Estimated R/sn */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Kasa ${Math.floor(snap.cash)} lira, tahmini gelir ${cpsDisplay}. Özeti aç`}
        style={[styles.pill, styles.cashCard, compact && styles.pillCompact]}
        onPress={() => {
          haptic('light');
          setCashInfoOpen(true);
        }}
      >
        <CoinIcon size={19} />
        <View style={styles.cashCol}>
          <AnimatedCashText
            cash={snap.cash}
            resetEpoch={snap.totalMoves * 10 + snap.tour}
            hasPendingOffline={snap.pendingOffline !== null}
            compact={compact}
            reducedMotion={reducedMotion}
          />
          <Text style={styles.cpsText} adjustsFontSizeToFit numberOfLines={1}>
            {cpsDisplay}
          </Text>
        </View>
      </Pressable>

      {/* 2. City + 0/6 progress + Tour badge -> opens Dünya */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${city.displayTitle}, Tur ${snap.tour}, ${snap.size} tariften ${completedCount} tamamlandı. Dünya ekranını aç`}
        style={[
          styles.pill,
          styles.cityCard,
          completedCount >= snap.size && styles.cityCardComplete,
          compact && styles.pillCompact,
        ]}
        onPress={() => {
          haptic('light');
          handleOpenWorld();
        }}
      >
        <View style={styles.cityTopRow}>
          <Text style={styles.cityText} numberOfLines={1}>
            {completedCount === snap.size && snap.size < 6 ? 'İlerle →' : city.shortName}
          </Text>
          {snap.tour >= 2 ? (
            <View style={styles.tourPill}>
              <Text style={styles.tourPillText}>T{snap.tour}</Text>
            </View>
          ) : null}
        </View>
        <Animated.View style={[styles.progressRow, { transform: [{ scale: badgeScale }] }]}>
          <View style={styles.miniDots}>
            {[0, 1, 2, 3, 4, 5].slice(0, snap.size).map((i) => (
              <View
                key={i}
                style={[styles.miniDot, i < completedCount && styles.miniDotFilled]}
              />
            ))}
          </View>
          <Text
            style={[styles.countText, completedCount >= snap.size && styles.countTextDone]}
            numberOfLines={1}
          >
            {completedCount}/{snap.size}
          </Text>
        </Animated.View>
      </Pressable>

      {/* 3. Diamonds -> jumps to Shop diamonds */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${formatDiamonds(snap.diamonds, true)} elmas, Dükkânın elmas bölümünü aç`}
        style={[styles.pill, styles.diamondCard, compact && styles.pillCompact]}
        onLayout={measureDiamondTarget}
        onPress={() => {
          haptic('light');
          measureDiamondTarget();
          onOpenShopDiamonds();
        }}
      >
        <View ref={diamondRef} collapsable={false}>
          <DiamondIcon size={17} />
        </View>
        <Text style={styles.diamondText} adjustsFontSizeToFit numberOfLines={1}>
          {formatDiamonds(snap.diamonds, false)}
        </Text>
      </Pressable>

      {/* 4. Optional Quests HUD button (44x44) */}
      {onOpenQuests ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={questClaimable ? 'Görevler, alınabilir ödül var' : 'Görevler'}
          style={[styles.pill, styles.iconCard, compact && styles.pillCompact]}
          onPress={() => {
            haptic('light');
            onOpenQuests();
          }}
        >
          <TargetIcon size={20} />
          {questClaimable ? <View style={styles.questDot} /> : null}
        </Pressable>
      ) : null}

      {/* 5. Settings gear (44x44) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ayarlar"
        style={[styles.pill, styles.iconCard, compact && styles.pillCompact]}
        onPress={() => {
          haptic('light');
          onOpenSettings();
        }}
      >
        <GearIcon size={21} color={colors.text} />
      </Pressable>

      {cashInfoOpen && <CashSummarySheet visible onClose={() => setCashInfoOpen(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 48,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'transparent',
  },
  rowCompact: { height: 44 },
  pill: {
    height: 44,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.outline,
    flexDirection: 'row',
    alignItems: 'center',
    ...shadow,
  },
  pillCompact: { height: 44 },
  cashCard: {
    flex: 1.2,
    minWidth: 100,
    paddingHorizontal: 6,
    gap: 4,
  },
  cashCol: { flex: 1, minWidth: 0, justifyContent: 'center' },
  cashText: {
    fontSize: 18,
    lineHeight: 21,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  cashTextCompact: { fontSize: 16, lineHeight: 19 },
  cpsText: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  cityCard: {
    flex: 1.05,
    minWidth: 88,
    paddingHorizontal: 6,
    flexDirection: 'column',
    justifyContent: 'center',
    gap: 2,
  },
  cityCardComplete: {
    backgroundColor: colors.mint,
    borderColor: colors.success,
  },
  cityTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  cityText: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: '800',
    color: colors.text,
    flexShrink: 1,
  },
  tourPill: {
    paddingHorizontal: 4,
    paddingVertical: 0.5,
    borderRadius: 4,
    backgroundColor: colors.copperAccent,
  },
  tourPillText: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '800',
    color: colors.onPrimary,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  miniDots: { flexDirection: 'row', gap: 2 },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.outline,
  },
  miniDotFilled: {
    backgroundColor: colors.sesame,
  },
  countText: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  countTextDone: { color: colors.success },
  diamondCard: {
    maxWidth: 88,
    flexShrink: 1,
    minWidth: 58,
    paddingHorizontal: 6,
    justifyContent: 'center',
    gap: 3,
  },
  diamondText: {
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '800',
    color: colors.diamond,
    fontVariant: ['tabular-nums'],
  },
  iconCard: {
    width: 44,
    justifyContent: 'center',
    position: 'relative',
  },
  questDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: colors.copper,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.text, textAlign: 'center' },
  modalCash: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.primary,
    textAlign: 'center',
    marginVertical: 10,
    fontVariant: ['tabular-nums'],
  },
  modalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalLabel: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  modalVal: { fontSize: 14, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  modalHint: { fontSize: 12, color: colors.textMuted, fontWeight: '600', marginTop: 10, textAlign: 'center' },
});
