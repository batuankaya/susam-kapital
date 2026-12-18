import React, { useRef } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { claimQuestDurable } from '../services/rewardFlow';
import { flushSave, useGameStore } from '../store/useGameStore';
import { getAdBoostRemainingSec } from '../engine/offline';
import { getQuestProgress } from '../engine/quests';
import { formatCountdown, formatDuration } from '../engine/format';
import { rootTx, formatCount, txFailureMessage } from './presentation';
import { colors, radius, shadow } from './theme';
import { haptic, ProgressBar } from './ui';
import { CheckIcon, TargetIcon } from './Icons';
import { emitDiamondFlight } from './uiEvents';

/**
 * İkinci HUD satırı (Tur 3): görev kartı + yalnız ×2 etkinken pasif geri sayım.
 * ×2 desteğinin tek edinim yolu kapıdaki ziyaretçi teklifidir (95 #1/#4): burada düğme, kilit/önizleme
 * penceresi, gösterim olayı veya doğrudan reklam çağrısı yoktur.
 */
export interface QuestClaimOutcome {
  ok: boolean;
  diamondsAwarded: number;
  /** Başarısızsa kullanıcıya gösterilecek tam metin. */
  message: string | null;
}

let questClaimInFlight = false;

/**
 * Görev ödülü: başarı yalnız kalıcı onaydan sonra (M1). Yazma doğrulanamazsa ödül
 * duyurulmaz; kökte "Kaydı doğrulayamadık. Tekrar dene." görünür ve aynı kimlik yeniden doğrulanır.
 */
export async function claimQuestConfirmed(): Promise<QuestClaimOutcome> {
  if (questClaimInFlight) return { ok: false, diamondsAwarded: 0, message: null };
  questClaimInFlight = true;
  try {
    const out = await claimQuestDurable();
    if (out.ok && out.result) {
      rootTx.report({ id: `quest_${out.result.questId}`, kind: 'quest', status: 'verified', reason: null });
      return { ok: true, diamondsAwarded: out.result.diamondsAwarded, message: null };
    }
    // Mutasyon yapıldı ama yazma doğrulanamadı: aynı kimlikle yalnız yazmayı yeniden doğrula.
    if (out.result) {
      const reason = out.reason ?? 'save_failed';
      rootTx.report({
        id: `quest_${out.result.questId}`,
        kind: 'quest',
        status: 'rejected',
        reason,
        retry: async () => {
          const again = await flushSave();
          return again.ok
            ? { status: 'verified' as const }
            : { status: 'rejected' as const, reason: again.error ?? 'save_failed' };
        },
      });
      return {
        ok: false,
        diamondsAwarded: out.result.diamondsAwarded,
        message: txFailureMessage({ status: 'rejected', reason }),
      };
    }
    return { ok: false, diamondsAwarded: 0, message: out.reason === 'busy' || out.reason === 'not_claimable' ? null : txFailureMessage({ status: 'rejected', reason: out.reason }) };
  } finally {
    questClaimInFlight = false;
  }
}

export function QuestBanner({
  compact,
  highlightReward,
  onNavigate,
}: {
  compact?: boolean;
  highlightReward?: boolean;
  /** Hedefe git: kök Avlu bölümü/satırı, Dünya veya Koleksiyon'a yönlendirir (hazır görevde çağrılmaz). */
  onNavigate?: () => void;
  /** @deprecated v2 imzası; Tur 3'te kullanılmaz (App.tsx'ten kaldırılabilir). */
  onSelectBusiness?: (id: string) => void;
}) {
  const p = useGameStore(
    useShallow((s) => {
      const q = getQuestProgress(s);
      const quest = q.quest;
      return {
        title: q.resolvedTitle || quest?.title || '',
        reward: quest?.rewardDiamonds ?? 0,
        current: Math.floor(q.current),
        target: q.target,
        ratio: Math.round(q.ratio * 100) / 100,
        done: q.isComplete,
      };
    }),
  );

  const boostLeft = useGameStore((s) => Math.ceil(getAdBoostRemainingSec(s, Date.now())));
    const questIconRef = useRef<React.ComponentRef<typeof View>>(null);

  const onPressQuest = async () => {
    if (p.done) {
      const out = await claimQuestConfirmed();
      if (out.ok) {
        haptic('success');
        AccessibilityInfo.announceForAccessibility(
          `Görev ödülü alındı: ${formatCount(out.diamondsAwarded)} elmas eklendi.`,
        );
        questIconRef.current?.measureInWindow((x, y, width, height) => {
          if (width > 0 && height > 0) {
            emitDiamondFlight({ x, y, width, height });
          }
        });
      }
      return;
    }
    haptic('light');
    onNavigate?.();
  };

  const questLabel = p.done ? `+${formatCount(p.reward)} elmas al` : p.title || 'Sonraki hedef';
  const questCounter = p.done ? '' : `${formatCount(p.current)}/${formatCount(p.target)}`;

  return (
    <View style={[styles.row, compact && styles.rowCompact]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          p.done
            ? `Görev tamamlandı: ${p.title}. +${formatCount(p.reward)} elmas al`
            : `Görev: ${questLabel}, ${questCounter}`
        }
        onPress={() => void onPressQuest()}
        style={[
          styles.questCard,
          compact && styles.cardCompact,
          p.done && styles.questDone,
          highlightReward && p.done && styles.questHighlight,
        ]}
      >
        <View ref={questIconRef} collapsable={false}>
          {p.done ? <CheckIcon size={18} color={colors.success} /> : <TargetIcon size={20} />}
        </View>
        <View style={styles.questMid}>
          <View style={styles.questTop}>
            <Text style={[styles.questTitle, p.done && styles.questTitleDone]} adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={2}>
              {questLabel}
            </Text>
            {questCounter ? (
              <Text style={styles.questCount} numberOfLines={1}>
                {questCounter}
              </Text>
            ) : null}
          </View>
          {!p.done ? (
            <ProgressBar ratio={p.ratio} height={4} color={colors.gold} trackColor={colors.surfaceAlt} />
          ) : null}
        </View>
      </Pressable>

      {boostLeft > 0 ? (
        <View
          style={[styles.boostPill, compact && styles.cardCompact]}
          accessible
          accessibilityRole="text"
          accessibilityLabel={`İki kat gelir aktif, ${formatDuration(boostLeft)} kaldı`}
        >
          <Text style={styles.miniBtnText} numberOfLines={1}>
            ×2
          </Text>
          <Text style={styles.miniBtnSub} adjustsFontSizeToFit numberOfLines={1}>
            {formatCountdown(boostLeft)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 48,
    paddingHorizontal: 8,
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'transparent',
  },
  rowCompact: { height: 44, paddingBottom: 0 },
  questCard: {
    flex: 1,
    minWidth: 0,
    height: 44,
    paddingHorizontal: 9,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.outline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    ...shadow,
  },
  cardCompact: { height: 44 },
  questDone: {
    backgroundColor: colors.mint,
    borderColor: colors.success,
  },
  questHighlight: {
    borderWidth: 2.5,
    borderColor: colors.focus,
  },
  questMid: { flex: 1, minWidth: 0, gap: 3 },
  questTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  questTitle: { fontSize: 13, lineHeight: 16, fontWeight: '800', color: colors.text, flexShrink: 1 },
  questTitleDone: { color: colors.success },
  questCount: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  boostPill: {
    width: 58,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.success,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: colors.successDark,
    borderBottomColor: colors.successDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    ...shadow,
  },
  miniBtnText: { fontSize: 13, lineHeight: 15, fontWeight: '800', color: colors.onPrimary },
  miniBtnSub: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '700',
    color: colors.onPrimary,
    fontVariant: ['tabular-nums'],
  },
});
