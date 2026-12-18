/**
 * HUD-triggered Quest Sheet (73: "Görevler HUD'dan açılır").
 * Preserves existing quest IDs, rewards, and diamond flight feedback.
 */
import React, { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../store/useGameStore';
import { getQuestProgress } from '../engine/quests';
import { claimQuestConfirmed } from './QuestBanner';
import { formatCount } from './presentation';
import { CheckIcon, DiamondIcon, TargetIcon } from './Icons';
import { colors, radius } from './theme';
import { Button, haptic, ProgressBar, Sheet } from './ui';
import { emitDiamondFlight } from './uiEvents';

export interface QuestModalProps {
  visible: boolean;
  onClose: () => void;
  /** Hedefe git (hazır olmayan görevde). */
  onNavigate?: () => void;
}

export function QuestModal({ visible, onClose, onNavigate }: QuestModalProps) {
  const [claimError, setClaimError] = useState<string | null>(null);
  const q = useGameStore(
    useShallow((s) => {
      const progress = getQuestProgress(s);
      return {
        id: progress.quest?.id ?? null,
        title: progress.resolvedTitle || progress.quest?.title || 'Tüm görevler tamamlandı',
        reward: progress.quest?.rewardDiamonds ?? 0,
        current: Math.floor(progress.current),
        target: progress.target,
        ratio: progress.ratio,
        done: progress.isComplete,
        completedCount: s.quests.completedQuestIds.length,
      };
    }),
  );
  const iconRef = useRef<React.ComponentRef<typeof View>>(null);

  if (!visible) return null;

  const onClaim = async () => {
    setClaimError(null);
    const out = await claimQuestConfirmed();
    if (out.ok) {
      haptic('success');
      AccessibilityInfo.announceForAccessibility(
        `Görev ödülü alındı: ${formatCount(out.diamondsAwarded)} elmas eklendi.`,
      );
      iconRef.current?.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) {
          emitDiamondFlight({ x, y, width, height });
        }
      });
    } else if (out.message) {
      setClaimError(out.message);
    }
  };

  return (
    <Sheet visible onClose={onClose}>
      <View style={styles.headerRow}>
        <View ref={iconRef} collapsable={false}>
          {q.done ? <CheckIcon size={24} color={colors.success} /> : <TargetIcon size={24} />}
        </View>
        <Text style={styles.title}>Görevler</Text>
      </View>

      <View style={[styles.questBox, q.done && styles.questBoxDone]}>
        <Text style={styles.questTitle}>{q.title}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.counter}>
            {formatCount(q.current)} / {formatCount(q.target)}
          </Text>
          {q.reward > 0 ? (
            <View style={styles.rewardPill}>
              <DiamondIcon size={14} />
              <Text style={styles.rewardText}>+{formatCount(q.reward)}</Text>
            </View>
          ) : null}
        </View>
        <ProgressBar
          ratio={q.ratio}
          color={q.done ? colors.success : colors.sesame}
          height={6}
          trackColor={colors.surfaceAlt}
        />
      </View>

      <Text style={styles.completedLine}>Tamamlanan görev: {q.completedCount}</Text>

      <View style={styles.actions}>
        {claimError ? <Text style={styles.claimError} accessibilityRole="alert">{claimError}</Text> : null}
        {!q.done && onNavigate ? (
          <Button variant="primary" label="Hedefe git" onPress={onNavigate} />
        ) : null}
        {q.done ? (
          <Button
            noHaptic
            variant="success"
            label={`Ödülü al · +${formatCount(q.reward)} elmas`}
            onPress={() => void onClaim()}
          />
        ) : null}
        <Button variant="ghost" label="Kapat" onPress={onClose} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  questBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: 8,
  },
  questBoxDone: { backgroundColor: colors.mint, borderColor: colors.success },
  questTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  counter: { fontSize: 13, fontWeight: '700', color: colors.textMuted, fontVariant: ['tabular-nums'] },
  rewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rewardText: { fontSize: 12, fontWeight: '800', color: colors.diamond },
  completedLine: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textAlign: 'center', marginTop: 8 },
  claimError: { fontSize: 13, fontWeight: '700', color: colors.error, textAlign: 'center' },
  actions: { gap: 8, marginTop: 14 },
});
