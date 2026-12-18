/**
 * Tur 3 World & Mastery Screen ("Dünya" — 73, 75, 79).
 *
 * - Segment 1 ("Rota"):
 *   Current tour & location, 6 recipe progress bars (0/6..6/6), 6-stop world route
 *   (ABD+ marked "Yakında" in first wave; legacy saves >=1 preserve their own menu),
 *   Move confirmation with explicit pending-tip & local-reset losses + pending-offline guard,
 *   and Tour 2 confirmation sheet at São Paulo 6/6.
 * - Segment 2 ("Ustalık"):
 *   3 branches × 2 nodes × 3 tiers (36 pts total), current -> next effect preview,
 *   and per-(tour, city) free full reset guarded against empty tree and double-confirm.
 */
import { RESTAURANT_ROUTES } from '../config/restaurants';
import React, { useEffect, useRef, useState } from 'react';
import { flushSave } from '../store/useGameStore';
import { rootTx } from '../components/presentation';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatCurrency } from '../engine/format';
import { analytics } from '../services/analytics';
import { CheckIcon, CloseIcon, KeyIcon, LockIcon, MasteryIcon, WorldTabIcon } from '../components/Icons';
import { colors, radius } from '../components/theme';
import { Badge, Button, Card, haptic, ProgressBar, Sheet } from '../components/ui';
import {
  buildMasteryResetViewModel,
  buildMoveConfirmViewModel,
  buildStandRowsViewModel,
  MASTERY_BRANCH_LABELS,
  MASTERY_NODES,
  MAX_RECIPE_LEVEL,
  TUR3_CITIES,
  type MasteryBranchId,
  type MasteryNodeId,
  useTur3Actions,
  useTur3Snapshot,
} from '../components/tur3Contract';

type WorldSegment = 'route' | 'mastery';

export interface WorldScreenProps {
  onMoved?: () => void;
  initialSegment?: WorldSegment;
  getInitialScrollY?: () => number;
  onScrollY?: (y: number) => void;
}

const BRANCH_ORDER: readonly MasteryBranchId[] = ['kitchen', 'hall', 'trade'];

export function WorldScreen({
  onMoved,
  initialSegment = 'route',
  getInitialScrollY,
  onScrollY,
}: WorldScreenProps) {
  const snap = useTur3Snapshot();
  const actions = useTur3Actions();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [seg, setSeg] = useState<WorldSegment>(initialSegment);
  const [moveConfirmOpen, setMoveConfirmOpen] = useState(false);
  const [tour2ConfirmOpen, setTour2ConfirmOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const moveInFlightRef = useRef(false);
  const tour2InFlightRef = useRef(false);
  const masteryInFlightRef = useRef(false);
  const resetInFlightRef = useRef(false);

  useEffect(() => {
    analytics.track('screen_view', { screen: 'world' });
  }, []);

  useEffect(() => {
    const savedY = getInitialScrollY?.() ?? 0;
    if (savedY > 0) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollTo({ y: savedY, animated: false });
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const standRows = buildStandRowsViewModel(snap);
  const moveVm = buildMoveConfirmViewModel(snap);
  const { stage } = moveVm;
  const destination = stage.nextName ?? moveVm.nextCity?.displayTitle ?? 'Yeni şube';
  const resetVm = buildMasteryResetViewModel(snap);

  const handleConfirmMove = async () => {
    if (moveInFlightRef.current || busy || !moveVm.canMoveToNextCity) return;
    moveInFlightRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await actions.moveToNextCity();
      if (res.ok) {
        haptic('success');
        setMoveConfirmOpen(false);
        onMoved?.();
        AccessibilityInfo.announceForAccessibility(
          `${destination} açıldı.`,
        );
      } else {
        setFeedback('Taşınma şu an tamamlanamadı.');
      }
    } finally {
      moveInFlightRef.current = false;
      setBusy(false);
    }
  };

  const handleConfirmTour2 = async () => {
    if (tour2InFlightRef.current || busy || !moveVm.canStartTour2) return;
    tour2InFlightRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await actions.startSecondTour();
      if (res.ok) {
        haptic('success');
        setTour2ConfirmOpen(false);
        AccessibilityInfo.announceForAccessibility('İkinci tur İstanbul Kadıköy şubesinde başladı.');
      } else {
        setFeedback('İkinci tur şu an başlatılamadı.');
      }
    } finally {
      tour2InFlightRef.current = false;
      setBusy(false);
    }
  };

  const handleUpgradeMastery = async (nodeId: MasteryNodeId, title: string) => {
    if (masteryInFlightRef.current) return;
    masteryInFlightRef.current = true;
    setFeedback(null);
    try {
      const durable = actions.upgradeMasteryDurable;
      const res: { ok: boolean; reason?: string; txId?: string; status?: string } = durable
        ? await durable(nodeId) : await Promise.resolve(actions.upgradeMastery(nodeId));
      if (res.ok) {
        haptic('success');
        AccessibilityInfo.announceForAccessibility(`${title} geliştirildi.`);
        rootTx.report({ id: `mastery_${nodeId}`, kind: 'mastery', status: 'verified', reason: null });
      } else if (res.reason === 'save_failed' || res.reason?.startsWith('save_') || res.status === 'unknown') {
        // Mutasyon yapılmış olabilir ama yazma doğrulanamadı: başarı gösterme, kökte uyar.
        rootTx.report({
          id: res.txId ?? `mastery_${nodeId}`,
          kind: 'mastery',
          status: 'unknown',
          reason: res.reason ?? 'unknown_write',
          retry: async () => {
            const again = await flushSave();
            return again.ok
              ? { status: 'verified' as const }
              : { status: 'unknown' as const, reason: again.error ?? 'save_failed' };
          },
        });
      } else {
        setFeedback('Ustalık geliştirilemedi.');
      }
    } finally {
      masteryInFlightRef.current = false;
    }
  };

  const handleConfirmMasteryReset = async () => {
    // Empty tree or double-confirm must NEVER consume a reset right (75 & 79).
    if (resetInFlightRef.current || busy || !resetVm.canReset || resetVm.isTreeEmpty) return;
    resetInFlightRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await actions.resetMastery();
      if (res.ok) {
        haptic('success');
        setResetConfirmOpen(false);
        AccessibilityInfo.announceForAccessibility(
          `Ustalık ağacı sıfırlandı. ${resetVm.spentPoints} puan iade edildi.`,
        );
      } else {
        setFeedback('Sıfırlama şu an tamamlanamadı.');
      }
    } finally {
      resetInFlightRef.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* 44 pt Segmented Header: Rota / Ustalık */}
      <View style={styles.segmentWrap}>
        <View style={styles.segment} accessibilityRole="tablist">
          <View style={styles.segmentFrame} pointerEvents="none" />
          {(
            [
              ['route', `Rota (${moveVm.completedCount}/${stage.count})`],
              ['mastery', `Ustalık (${snap.masteryPointsAvailable})`],
            ] as const
          ).map(([id, label]) => {
            const active = seg === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={styles.segTouch}
                onPress={() => {
                  haptic('light');
                  setSeg(id);
                  setFeedback(null);
                }}
              >
                <View style={[styles.segPill, active && styles.segPillActive]}>
                  <Text style={[styles.segText, active && styles.segTextActive]} numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {seg === 'route' ? (
        <>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            onScroll={(e) => onScrollY?.(e.nativeEvent.contentOffset.y)}
            scrollEventThrottle={64}
          >
            {/* Current Stop & Tour Summary */}
            <Card style={styles.card}>
              <View style={styles.cityHeader}>
                <View style={styles.cityTitleWrap}>
                  <WorldTabIcon size={24} active />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cityTitle} numberOfLines={2}>
                      {moveVm.currentCity.displayTitle}
                    </Text>
                    <Text style={styles.citySub} numberOfLines={2}>
                      {stage.name} · {stage.index + 1}/{stage.route.length}
                    </Text>
                  </View>
                </View>
                <View style={styles.badgesCol}>
                  <Badge text={`Tur ${snap.tour}`} variant={snap.tour >= 2 ? 'copper' : 'primary'} />
                  <Badge
                    text={`${moveVm.completedCount}/${stage.count}`}
                    variant={moveVm.completedCount === stage.count ? 'gold' : 'primary'}
                  />
                </View>
              </View>

              {snap.tour >= 2 ? (
                <Text style={styles.tour2Banner}>
                  Tur 2 kuralları aktif: yerel fiyatlar ×2, pişirme ve taşıma süreleri ×1,15.
                </Text>
              ) : null}

              {snap.usingSharedRoomFallback ? (
                <Text style={styles.legacyNote}>
                  Bu kayıt ileri bir konumda korundu. Kendi menüsüyle oynanır; oda görünümü geçici ortak tasarımla gösterilir.
                </Text>
              ) : null}

              <Text style={styles.sectionHead}>Şehirdeki restoranlar</Text>
              <View style={styles.routeSteps}>
                {stage.route.map((size, i) => (
                  <View key={size} style={[styles.step, i === stage.index && styles.currentStep]}>
                    <Text style={styles.stepNumber}>{size}</Text>
                    <Text style={styles.stepLabel}>tezgâh</Text>
                  </View>
                ))}
              </View>
              {moveVm.isSixOfSix ? (
                <View style={styles.sixCompleteBox}>
                  <KeyIcon size={16} variant="cini" />
                  <Text style={styles.sixCompleteText}>
                    6/6 tamamlandı! Çini anahtar kazanıldı. Serbest servis sürer.
                  </Text>
                </View>
              ) : null}
            </Card>

            {/* 6 Recipe Progress Bars (73) */}
            <Card style={styles.card}>
              <Text style={styles.sectionHead}>Şube Tarifleri ({moveVm.completedCount}/{stage.count})</Text>
              {standRows.map((row) => (
                <View key={row.recipe.id} style={styles.recipeProgRow}>
                  <View style={styles.recipeProgTop}>
                    <Text style={styles.recipeProgName} numberOfLines={1}>
                      {row.slot}. {row.recipe.name}
                    </Text>
                    <Text style={styles.recipeProgVal} numberOfLines={1}>
                      {row.isComplete
                        ? `25/25 Tam · ${row.formattedCurrentV}`
                        : row.isLocked
                          ? 'Kilitli'
                          : `Sv.${row.level}/${MAX_RECIPE_LEVEL} · ${row.formattedCurrentV}`}
                    </Text>
                  </View>
                  <ProgressBar
                    ratio={row.level / MAX_RECIPE_LEVEL}
                    color={row.isComplete ? colors.success : colors.sesame}
                    height={5}
                    trackColor={colors.surfaceAlt}
                  />
                </View>
              ))}
            </Card>

            {/* 6 World Locations Route (75 & 79: ABD "Yakında" in first wave) */}
            <Card style={styles.card}>
              <Text style={styles.sectionHead}>Dünya Rotası</Text>
              {TUR3_CITIES.map((c) => {
                const isCurrent = c.index === snap.cityIndex;
                const isDone = snap.completedCitiesInTour.includes(c.index);
                const isComingSoon = c.index > snap.maxPlayableCityIndex && !isCurrent;
                return (
                  <View
                    key={c.index}
                    style={[
                      styles.stopRow,
                      isCurrent && styles.stopRowActive,
                      isComingSoon && styles.stopRowSoon,
                    ]}
                  >
                    <View style={[styles.stopDot, { backgroundColor: c.accentColor }]}>
                      <Text style={styles.stopDotText}>{c.index + 1}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.stopTitle} numberOfLines={1}>
                        {c.displayTitle}
                      </Text>
                      <Text style={styles.stopSub} numberOfLines={1}>
                        {RESTAURANT_ROUTES[c.index].length} restoran · {RESTAURANT_ROUTES[c.index].join(' → ')} tezgâh
                      </Text>
                    </View>
                    {isCurrent ? (
                      <Badge text="Mevcut" variant="primary" />
                    ) : isDone ? (
                      <Badge text="6/6" variant="gold" />
                    ) : isComingSoon ? (
                      <Badge text="Yakında" variant="copper" />
                    ) : (
                      <Badge text={c.index === snap.cityIndex + 1 ? 'Sıradaki' : 'Kilitli'}
                        variant={c.index === snap.cityIndex + 1 ? 'gold' : 'copper'} />
                    )}
                  </View>
                );
              })}
            </Card>

            {feedback ? <Text style={styles.errorText}>{feedback}</Text> : null}
          </ScrollView>

          {/* Fixed Bottom Move / Tour 2 CTA */}
          <View style={styles.footer}>
            {moveVm.blockedByPendingOffline ? (
              <Button
                noHaptic
                variant="locked"
                label="Önce çevrimdışı kazancı topla"
                sublabel={`Bekleyen: ${formatCurrency(moveVm.pendingOfflineCash)}`}
                onPress={() => {}}
              />
            ) : stage.next ? (
              <Button
                variant={moveVm.canMoveToNextCity ? 'affordable' : 'locked'}
                disabled={busy || !moveVm.canMoveToNextCity}
                label={`${stage.nextName} · ${stage.next} tezgâh`}
                sublabel={moveVm.canMoveToNextCity ? 'Restoran tamamlandı · Geçişi incele'
                  : `${stage.count - moveVm.completedCount} tarif daha Sv.25 olmalı`}
                onPress={() => setMoveConfirmOpen(true)}
              />
            ) : moveVm.isTour2FinalComplete ? (
              <Button
                noHaptic
                variant="completed"
                label="İkinci tur tamamlandı · Serbest servis"
                onPress={() => {}}
              />
            ) : moveVm.nextCityLockedByWave && moveVm.nextCity ? (
              <Button
                noHaptic
                variant="locked"
                label={`${moveVm.nextCity.country} · ${moveVm.nextCity.city} — Yakında`}
                sublabel={
                  moveVm.isSixOfSix
                    ? '6/6 tamamlandı · Serbest servis sürüyor'
                    : `${moveVm.completedCount}/${stage.count} tarif tamamlandı`
                }
                onPress={() => {}}
              />
            ) : moveVm.canStartTour2 ? (
              <Button
                variant="affordable"
                showArrow
                label="İkinci tura başla"
                sublabel="İstanbul'a dön · Fiyat ×2, Süre ×1,15"
                onPress={() => setTour2ConfirmOpen(true)}
              />
            ) : moveVm.canMoveToNextCity && moveVm.nextCity ? (
              <Button
                variant="affordable"
                showArrow
                label={`${moveVm.nextCity.shortName} şubesine taşın`}
                sublabel="6/6 tamam · Taşınma özetini gör"
                onPress={() => setMoveConfirmOpen(true)}
              />
            ) : (
              <Button
                noHaptic
                variant="locked"
                label={
                  moveVm.nextCity
                    ? `${moveVm.nextCity.shortName} şubesine taşın`
                    : 'İkinci tura başla'
                }
                sublabel={`${6 - moveVm.completedCount} tarif daha Sv.25 olmalı`}
                onPress={() => {}}
              />
            )}
          </View>
        </>
      ) : (
        /* Segment 2: Ustalık (Mastery Tree + Free Reset) */
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          onScroll={(e) => onScrollY?.(e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={64}
        >
          <Card style={styles.card}>
            <View style={styles.masterySummaryRow}>
              <View style={styles.masteryPill}>
                <MasteryIcon size={18} />
                <Text style={styles.masteryCountText}>
                  Mevcut puan: {snap.masteryPointsAvailable}
                </Text>
              </View>
              <Text style={styles.masterySpentText}>
                Harcanan: {resetVm.spentPoints} / 36
              </Text>
            </View>
            <Text style={styles.note}>
              {snap.tour >= 2
                ? 'Ustalık puanları yalnızca Tur 1\'de kazanılır (en çok 36). Harcamak bonusları düşürmez.'
                : 'Her tam tarif (Sv.25) konum başına 1 ustalık puanı verir. Kademe bedelleri: 1, 2, 3 puan.'}
            </Text>
          </Card>

          {BRANCH_ORDER.map((branch) => {
            const nodes = MASTERY_NODES.filter((n) => n.branch === branch);
            return (
              <Card key={branch} style={styles.card}>
                <Text style={styles.sectionHead}>{MASTERY_BRANCH_LABELS[branch]}</Text>
                {nodes.map((node) => {
                  const lv = snap.masteryLevels[node.id] ?? 0;
                  const isMaxed = lv >= 3;
                  const reqNodeLv = node.requiresNodeId
                    ? snap.masteryLevels[node.requiresNodeId] ?? 0
                    : 3;
                  const reqMet = !node.requiresLevel || reqNodeLv >= node.requiresLevel;
                  const nextCost = isMaxed ? 0 : node.tierCosts[lv];
                  const canAfford = reqMet && !isMaxed && snap.masteryPointsAvailable >= nextCost;
                  const curBonus = lv * node.perTierValue;
                  const nextBonus = (lv + 1) * node.perTierValue;
                  const fmtBonus = (v: number) =>
                    node.effectUnit === 'pct' ? `+%${v}` : `+${v} puan`;

                  return (
                    <View
                      key={node.id}
                      style={[
                        styles.masteryRow,
                        !reqMet && styles.masteryRowLocked,
                        isMaxed && styles.masteryRowMaxed,
                      ]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.masteryTopLine}>
                          <Text style={styles.masteryTitle}>{node.title}</Text>
                          <Badge text={`${lv}/3`} variant={isMaxed ? 'gold' : 'primary'} />
                        </View>
                        <Text style={styles.masteryEffect}>
                          {isMaxed
                            ? `${fmtBonus(curBonus)} ${node.shortEffectLabel} (Tam)`
                            : `${fmtBonus(curBonus)} → ${fmtBonus(nextBonus)} ${node.shortEffectLabel}`}
                        </Text>
                        {!reqMet ? (
                          <View style={styles.lockRow}>
                            <LockIcon size={11} color={colors.disabledText} />
                            <Text style={styles.lockText}>
                              Kök düğüm Sv.{node.requiresLevel} olunca açılır
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {isMaxed ? (
                        <Button
                          noHaptic
                          compact
                          variant="completed"
                          label="Tam"
                          onPress={() => {}}
                          style={styles.masteryBtn}
                        />
                      ) : !reqMet ? (
                        <Button
                          noHaptic
                          compact
                          variant="locked"
                          label="Kilitli"
                          sublabel={`${nextCost} puan`}
                          onPress={() => {}}
                          style={styles.masteryBtn}
                        />
                      ) : canAfford ? (
                        <Button
                          noHaptic
                          compact
                          variant="affordable"
                          showArrow
                          label="Aç"
                          sublabel={`${nextCost} puan`}
                          onPress={() => void handleUpgradeMastery(node.id, node.title)}
                          style={styles.masteryBtn}
                        />
                      ) : (
                        <Button
                          noHaptic
                          compact
                          disabled
                          label={`${nextCost} puan`}
                          sublabel="Puan eksik"
                          onPress={() => {}}
                          style={styles.masteryBtn}
                        />
                      )}
                    </View>
                  );
                })}
              </Card>
            );
          })}

          {/* Free Full Reset Card per (tour, cityIndex) (75 & 79) */}
          <Card style={styles.card}>
            <Text style={styles.sectionHead}>Ücretsiz Ustalık Sıfırlama</Text>
            <Text style={styles.note}>
              Her tur ve konumda bir kez tüm ustalık puanlarını ücretsiz iade edebilirsin. Boş ağaç hakkı tüketmez; hak birikmez.
            </Text>
            {resetVm.disabledReason ? (
              <Text style={styles.resetHint}>{resetVm.disabledReason}</Text>
            ) : null}
            <Button
              noHaptic
              variant={resetVm.canReset ? 'ghost' : 'locked'}
              disabled={!resetVm.canReset || busy}
              label={
                resetVm.canReset
                  ? `Ağacı sıfırla (+${resetVm.spentPoints} puan iade)`
                  : resetVm.isTreeEmpty
                    ? 'Sıfırlama (ağaç boş)'
                    : 'Sıfırlama hakkı kullanıldı'
              }
              onPress={() => {
                if (resetVm.canReset && !resetVm.isTreeEmpty) {
                  setResetConfirmOpen(true);
                }
              }}
            />
          </Card>

          {feedback ? <Text style={styles.errorText}>{feedback}</Text> : null}
        </ScrollView>
      )}

      {/* Move Confirmation Sheet (with explicit losses & pending-tip warning) */}
      <Sheet
        visible={moveConfirmOpen}
        onClose={() => setMoveConfirmOpen(false)}
        dismissable={!busy}
      >
        <Text style={styles.sheetTitle}>
          {destination} açılsın mı?
        </Text>
        {moveVm.grantsFirstMoveOfflineCap ? (
          <Text style={styles.sheetBonus}>
            İlk taşınma ödülü: +2 saat çevrimdışı kasa tavanı otomatik açılır.
          </Text>
        ) : null}

        {moveVm.pendingTipsCount > 0 ? (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>
              Dikkat: Masalarda toplanmamış {moveVm.pendingTipsCount} bahşiş (
              {formatCurrency(moveVm.pendingTipsCash)}) taşınmada silinir!
            </Text>
          </View>
        ) : null}

        <Text style={[styles.sheetHead, { color: colors.copper }]}>Taşınmada sıfırlanır</Text>
        {moveVm.lossLines.map((line) => (
          <View key={line} style={styles.listItem}>
            <CloseIcon size={12} color={colors.copper} />
            <Text style={styles.listText}>{line}</Text>
          </View>
        ))}

        <Text style={styles.sheetHead}>Korunur</Text>
        {moveVm.keptLines.map((line) => (
          <View key={line} style={styles.listItem}>
            <CheckIcon size={14} color={colors.success} />
            <Text style={styles.listText}>{line}</Text>
          </View>
        ))}

        <View style={styles.sheetActions}>
          <Button
            noHaptic
            variant="affordable"
            showArrow
            disabled={busy || !moveVm.canMoveToNextCity}
            label="Evet, taşın"
            onPress={() => void handleConfirmMove()}
          />
          <Button
            variant="ghost"
            disabled={busy}
            label="Vazgeç"
            onPress={() => setMoveConfirmOpen(false)}
          />
        </View>
      </Sheet>

      {/* Tour 2 Confirmation Sheet (75) */}
      <Sheet
        visible={tour2ConfirmOpen}
        onClose={() => setTour2ConfirmOpen(false)}
        dismissable={!busy}
      >
        <Text style={styles.sheetTitle}>İkinci tura başlansın mı?</Text>
        <Text style={styles.sheetSub}>
          İstanbul Kadıköy şubesine dönersin. Serbest servisi sürdürmek istersen vazgeçebilirsin.
        </Text>
        <View style={styles.warningBox}>
          <Text style={styles.warningText}>
            İkinci tur kuralları: Yerel fiyatlar ×2 (1,25^c üzerine), pişirme ve taşıma süreleri ×1,15. Masa yenileme ve temel satış B ×1 kalır.
          </Text>
        </View>
        <Text style={styles.sheetHead}>İkinci turda</Text>
        <View style={styles.listItem}>
          <CheckIcon size={14} color={colors.success} />
          <Text style={styles.listText}>
            Koleksiyon, anahtarlar, garanti sayacı, elmas, ustalık ve kalıcı haklar korunur.
          </Text>
        </View>
        <View style={styles.listItem}>
          <CheckIcon size={14} color={colors.success} />
          <Text style={styles.listText}>
            Her konumda ilk 6/6 tamamlama yine 1 çini anahtar verir.
          </Text>
        </View>
        <View style={styles.listItem}>
          <CloseIcon size={12} color={colors.copper} />
          <Text style={styles.listText}>
            Yeni ustalık puanı kazanılmaz (en çok 36 puan, yalnız Tur 1). İlk taşınma +2 saat tekrarlanmaz.
          </Text>
        </View>
        <View style={styles.listItem}>
          <CloseIcon size={12} color={colors.copper} />
          <Text style={styles.listText}>
            Yerel nakit, tarifler, masa/ekip ve toplanmamış bahşişler sıfırlanır.
          </Text>
        </View>
        <View style={styles.sheetActions}>
          <Button
            noHaptic
            variant="affordable"
            showArrow
            disabled={busy || !moveVm.canStartTour2}
            label="Evet, ikinci tura başla"
            onPress={() => void handleConfirmTour2()}
          />
          <Button
            variant="ghost"
            disabled={busy}
            label="Vazgeç"
            onPress={() => setTour2ConfirmOpen(false)}
          />
        </View>
      </Sheet>

      {/* Mastery Free Reset Confirmation Sheet (75 & 79) */}
      <Sheet
        visible={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        dismissable={!busy}
      >
        <Text style={styles.sheetTitle}>Ustalık ağacı sıfırlansın mı?</Text>
        <Text style={styles.sheetBonus}>
          +{resetVm.spentPoints} ustalık puanı ücretsiz iade edilir.
        </Text>
        <Text style={styles.sheetHead}>Etki farkı</Text>
        {resetVm.effectDiffs.map((diff) => (
          <View key={diff.nodeId} style={styles.diffRow}>
            <Text style={styles.diffTitle}>{diff.title}</Text>
            <Text style={styles.diffVal}>
              {diff.beforeLabel} → {diff.afterLabel}
            </Text>
          </View>
        ))}
        <Text style={styles.resetFooterNote}>
          Başlamış pişirme/taşıma süresi ve mevcut sipariş değerleri korunur. Bu konumda sıfırlama hakkı bir kez kullanılır.
        </Text>
        <View style={styles.sheetActions}>
          <Button
            noHaptic
            variant="affordable"
            disabled={busy || !resetVm.canReset || resetVm.isTreeEmpty}
            label={`Evet, sıfırla (+${resetVm.spentPoints} puan)`}
            onPress={() => void handleConfirmMasteryReset()}
          />
          <Button
            variant="ghost"
            disabled={busy}
            label="Vazgeç"
            onPress={() => setResetConfirmOpen(false)}
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexShrink: 1 },
  segmentWrap: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  segment: { flexDirection: 'row', height: 44, position: 'relative' },
  segmentFrame: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  segTouch: { flex: 1, height: 44, padding: 3 },
  segPill: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md - 4 },
  segPillActive: { backgroundColor: colors.primary },
  segText: { fontSize: 13, lineHeight: 17, fontWeight: '700', color: colors.textMuted },
  segTextActive: { color: colors.onPrimary, fontWeight: '800' },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  card: { gap: 8, shadowOpacity: 0, elevation: 0 },
  cityHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cityTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  cityTitle: { fontSize: 15, lineHeight: 19, fontWeight: '800', color: colors.text },
  citySub: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: colors.textMuted },
  badgesCol: { alignItems: 'flex-end', gap: 4 },
  tour2Banner: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: colors.copper,
    backgroundColor: colors.surfaceAlt,
    padding: 8,
    borderRadius: radius.sm,
  },
  legacyNote: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.textMuted,
    backgroundColor: colors.surfaceAlt,
    padding: 8,
    borderRadius: radius.sm,
  },
  sixCompleteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.mint,
    borderWidth: 1,
    borderColor: colors.success,
  },
  sixCompleteText: { fontSize: 12, lineHeight: 16, fontWeight: '800', color: colors.success, flex: 1 },
  sectionHead: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
    textTransform: 'uppercase',
  },
  step: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: 8, backgroundColor: colors.surfaceAlt },
  currentStep: { backgroundColor: colors.gold },
  stepNumber: { fontSize: 16, fontWeight: '900', color: colors.text },
  stepLabel: { fontSize: 10, fontWeight: '600', color: colors.text },
  routeSteps: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  recipeProgRow: { gap: 3 },
  recipeProgTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  recipeProgName: { fontSize: 13, fontWeight: '700', color: colors.text, flex: 1 },
  recipeProgVal: { fontSize: 11, fontWeight: '700', color: colors.textMuted, fontVariant: ['tabular-nums'] },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stopRowActive: { borderColor: colors.primary, borderWidth: 1.5, backgroundColor: colors.mint },
  stopRowSoon: { opacity: 0.78, backgroundColor: colors.surfaceAlt },
  stopDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopDotText: { fontSize: 12, fontWeight: '800', color: colors.onPrimary },
  stopTitle: { fontSize: 13, fontWeight: '800', color: colors.text },
  stopSub: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  masterySummaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  masteryPill: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  masteryCountText: { fontSize: 15, fontWeight: '800', color: colors.text },
  masterySpentText: { fontSize: 13, fontWeight: '700', color: colors.textMuted, fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textMuted },
  masteryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1.2,
    borderColor: colors.border,
  },
  masteryRowLocked: { backgroundColor: colors.surfaceAlt },
  masteryRowMaxed: { borderColor: colors.success, backgroundColor: colors.surface },
  masteryTopLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  masteryTitle: { fontSize: 14, fontWeight: '800', color: colors.text },
  masteryEffect: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.success },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  lockText: { fontSize: 11, fontWeight: '700', color: colors.disabledText },
  masteryBtn: { width: 92 },
  resetHint: { fontSize: 12, fontWeight: '700', color: colors.disabledText },
  errorText: { fontSize: 12, fontWeight: '700', color: colors.error, textAlign: 'center' },
  sheetTitle: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  sheetSub: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textMuted, textAlign: 'center', marginTop: 4 },
  sheetBonus: { fontSize: 14, fontWeight: '800', color: colors.success, textAlign: 'center', marginTop: 6 },
  warningBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.rarityEpicBg,
    borderWidth: 1,
    borderColor: colors.copperAccent,
  },
  warningText: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.copper },
  sheetHead: { fontSize: 12, fontWeight: '800', color: colors.primary, marginTop: 10, marginBottom: 2 },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 1 },
  listText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.text, flex: 1 },
  diffRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  diffTitle: { fontSize: 13, fontWeight: '800', color: colors.text },
  diffVal: { fontSize: 12, fontWeight: '700', color: colors.copper, fontVariant: ['tabular-nums'] },
  resetFooterNote: { fontSize: 11, lineHeight: 15, fontWeight: '600', color: colors.textMuted, marginTop: 8 },
  sheetActions: { gap: 8, marginTop: 14 },
});
