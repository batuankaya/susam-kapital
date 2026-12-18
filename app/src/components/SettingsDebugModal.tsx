import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { getLoadGate, useGameStore } from '../store/useGameStore';
import { formatDuration } from '../engine/format';
import { analytics } from '../services/analytics';
import { isAdInFlight } from '../services/rewardFlow';
import type { RetentionSummary } from '../services/types';
import { BALANCE_VERSION, BUILD } from '../services/buildInfo';
import { GuideContent } from './GuideSheet';
import { CloseIcon, GearIcon, LockIcon, MasteryIcon } from './Icons';
import { colors, radius } from './theme';
import {
  Button,
  isHapticsEnabled,
  setHapticsEnabled,
} from './ui';

export interface SettingsDebugModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenGuide?: () => void;
}

export function canResetGameSafely(state: {
  adOpen?: boolean;
  pendingOffline?: unknown | null;
  loadReady?: boolean;
}): { allowed: boolean; reason: string | null } {
  if (state.loadReady === false) {
    return { allowed: false, reason: 'Kayıt hazır olmadan oyun sıfırlanamaz.' };
  }
  if (state.adOpen) {
    return { allowed: false, reason: 'Açık reklam tamamlanmadan oyun sıfırlanamaz.' };
  }
  if (state.pendingOffline !== null && state.pendingOffline !== undefined) {
    return {
      allowed: false,
      reason: 'Bekleyen çevrimdışı kazanç tahsil edilmeden oyun sıfırlanamaz.',
    };
  }
  return { allowed: true, reason: null };
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

export function SettingsDebugModal({ visible, onClose, onOpenGuide }: SettingsDebugModalProps) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [view, setView] = useState<'settings' | 'guide'>('settings');
  const [summary, setSummary] = useState<RetentionSummary | null>(null);
  const [testMode, setTestModeState] = useState(false);
  const [hapticsOn, setHapticsOn] = useState(() => isHapticsEnabled());
  const [error, setError] = useState<string | null>(null);
  const [resetBlockedReason, setResetBlockedReason] = useState<string | null>(null);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    setView('settings');
    setResetBlockedReason(null);
  }

  const refresh = useCallback(async () => {
    try {
      setSummary(await analytics.getRetentionSummary());
      setTestModeState(analytics.isTestMode());
      setError(null);
    } catch {
      setError('Ölçüm özeti okunamadı.');
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    analytics.track('debug_opened');
    analytics.pauseActive('debug'); // debug time is not play time
    void analytics
      .getRetentionSummary()
      .then((res) => {
        if (!alive) return;
        setSummary(res);
        setTestModeState(analytics.isTestMode());
        setError(null);
      })
      .catch(() => {
        if (alive) setError('Ölçüm özeti okunamadı.');
      });
    return () => {
      alive = false;
      analytics.resumeActive('debug');
    };
  }, [visible]);

  const handleClose = useCallback(() => {
    setView('settings');
    setResetBlockedReason(null);
    onClose();
  }, [onClose]);

  const handleRequestClose = useCallback(() => {
    if (view === 'guide' && !onOpenGuide) {
      setView('settings');
      return;
    }
    handleClose();
  }, [handleClose, onOpenGuide, view]);

  const openGuide = () => {
    if (onOpenGuide) {
      onOpenGuide();
      return;
    }
    setView('guide');
  };

  const toggleHaptics = (on: boolean) => {
    setHapticsOn(on);
    setHapticsEnabled(on);
  };

  const share = async () => {
    try {
      analytics.track('export_requested');
      const message = await analytics.exportJSON();
      await Share.share({ message });
    } catch {
      setError('Paylaşım başarısız oldu.');
    }
  };

  const toggleTest = async (on: boolean) => {
    setTestModeState(on);
    try {
      await analytics.setTestMode(on);
    } catch {
      setTestModeState(analytics.isTestMode());
    }
  };

  const resetGame = () => {
    const current = useGameStore.getState();
    const safety = canResetGameSafely({
      adOpen: Boolean(current.service.activeOffer?.watching) || isAdInFlight(),
      pendingOffline: current.pendingOffline,
      loadReady: getLoadGate().writeAllowed,
    });
    if (!safety.allowed) {
      const reason = safety.reason ?? 'Oyun şu anda sıfırlanamaz.';
      setResetBlockedReason(reason);
      Alert.alert('Sıfırlama engellendi', reason);
      return;
    }
    setResetBlockedReason(null);
    Alert.alert('Oyun sıfırlansın mı?', 'Tüm ilerleme silinir. Bu işlem geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sıfırla',
        style: 'destructive',
        onPress: () => {
          const latest = useGameStore.getState();
          const recheck = canResetGameSafely({
            adOpen: Boolean(latest.service.activeOffer?.watching) || isAdInFlight(),
            pendingOffline: latest.pendingOffline,
            loadReady: getLoadGate().writeAllowed,
          });
          if (!recheck.allowed) {
            const reason = recheck.reason ?? 'Oyun şu anda sıfırlanamaz.';
            setResetBlockedReason(reason);
            Alert.alert('Sıfırlama engellendi', reason);
            return;
          }
          useGameStore.getState().resetGame(Date.now());
          handleClose();
        },
      },
    ]);
  };

  const resetMetrics = () =>
    Alert.alert('Ölçüm sıfırlansın mı?', 'Kayıtlı tüm ölçüm verileri silinir. Oyun ilerlemesi korunur.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sıfırla',
        style: 'destructive',
        onPress: () => {
          void analytics.clear().then(refresh, () => setError('Ölçüm sıfırlanamadı.'));
        },
      },
    ]);

  const yn = (b: boolean) => (b ? 'Evet' : 'Hayır');

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleRequestClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          {view === 'guide' && !onOpenGuide ? (
            <GuideContent onBack={() => setView('settings')} onClose={handleClose} />
          ) : (
            <>
              <View style={styles.header}>
                <View style={styles.titleRow}>
                  <GearIcon size={20} color={colors.text} />
                  <Text style={styles.title}>Ayarlar</Text>
                </View>
                <Pressable
                  onPress={handleClose}
                  accessibilityRole="button"
                  accessibilityLabel="Kapat"
                  style={styles.close}
                >
                  <CloseIcon size={18} color={colors.text} />
                </Pressable>
              </View>

              <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
                {/* Section 1: Player Help (clearly separated from Developer Metrics & Reset) */}
                <Text style={styles.section}>Yardım</Text>
                <View style={styles.prefGroup}>
                  <Pressable
                    onPress={openGuide}
                    accessibilityRole="button"
                    accessibilityLabel="Nasıl oynanır?"
                    style={({ pressed }) => [styles.helpRow, pressed && styles.helpRowPressed]}
                  >
                    <View style={styles.helpIconWrap}>
                      <MasteryIcon size={20} color={colors.sesame} />
                    </View>
                    <View style={styles.prefText}>
                      <Text style={styles.prefLabel}>Nasıl oynanır?</Text>
                      <Text style={styles.muted}>
                        Teslim, bahşiş, öncelik, ×2 gelir, atlama, anahtar ve 6/6
                      </Text>
                    </View>
                    <View style={styles.openBadge}>
                      <Text style={styles.openBadgeText}>Aç</Text>
                    </View>
                  </Pressable>
                </View>

                {/* Section 2: Player Preferences */}
                <Text style={[styles.section, { marginTop: 10 }]}>Tercihler</Text>
                <View style={styles.prefGroup}>
                  <View style={styles.prefRow}>
                    <View style={styles.prefText}>
                      <Text style={styles.prefLabel}>Titreşim</Text>
                      <Text style={styles.muted}>Dokunma ve satın alma titreşimi</Text>
                    </View>
                    <Switch
                      value={hapticsOn}
                      onValueChange={toggleHaptics}
                      trackColor={{ false: colors.disabled, true: colors.primary }}
                      thumbColor={colors.surface}
                      accessibilityLabel="Titreşim"
                    />
                  </View>

                  <View
                    style={[styles.prefRow, styles.prefRowBorder, styles.prefDisabled]}
                    accessibilityLabel="Ses efektleri kullanılamıyor, yakında eklenecek"
                  >
                    <View style={styles.prefText}>
                      <Text style={[styles.prefLabel, { color: colors.disabledText }]}>Ses efektleri</Text>
                      <Text style={styles.muted}>Ses altyapısı henüz eklenmedi</Text>
                    </View>
                    <View style={styles.soonBadge}>
                      <Text style={styles.soonText}>Yakında</Text>
                    </View>
                  </View>
                </View>

                {/* Section 3: Developer / Measurement */}
                <Text style={[styles.section, { marginTop: 10 }]}>Geliştirici · Ölçüm ve test</Text>
                <View style={styles.devBox}>
                  <Row label="Yapı" value={BUILD} />
                  <Row label="Denge" value={BALANCE_VERSION} />

                  <View style={styles.divider} />

                  {summary ? (
                    <>
                      <Row label="İlk açılış" value={summary.firstSeenDate} />
                      <Row label="Kurulumdan beri gün" value={String(summary.daysSinceInstall)} />
                      <Row label="D1 geri dönüş" value={yn(summary.d1Retained)} />
                      <Row label="D7 geri dönüş" value={yn(summary.d7Retained)} />
                      <Row label="Oturum sayısı" value={String(summary.totalSessions)} />
                      <Row label="Ortalama oturum" value={formatDuration(summary.avgSessionDurationSec)} />
                      <Row label="Toplam süre" value={formatDuration(summary.totalPlayTimeSec)} />
                      <Row label="Bugünkü süre" value={formatDuration(summary.todayPlayTimeSec)} />
                      <Row
                        label="İlk alım"
                        value={
                          summary.hasPurchased && summary.firstPurchaseAtSec !== null
                            ? `${formatDuration(summary.firstPurchaseAtSec)} sonra`
                            : 'Yok'
                        }
                      />
                      <Row
                        label="Reklam (teklif / kabul)"
                        value={`${summary.adOffersShown} / ${summary.adOffersAccepted}`}
                      />
                    </>
                  ) : (
                    <Text style={styles.muted}>Yükleniyor…</Text>
                  )}
                  {error ? <Text style={styles.error}>{error}</Text> : null}

                  <View style={styles.prefRow}>
                    <View style={styles.prefText}>
                      <Text style={styles.prefLabel}>Test modu</Text>
                      <Text style={styles.muted}>Açıkken veriler test olarak işaretlenir</Text>
                    </View>
                    <Switch
                      value={testMode}
                      onValueChange={(on) => void toggleTest(on)}
                      trackColor={{ false: colors.disabled, true: colors.primary }}
                      thumbColor={colors.surface}
                      accessibilityLabel="Test modu"
                    />
                  </View>

                  <View style={styles.devButtons}>
                    <Button variant="ghost" compact label="Özeti yenile" onPress={() => void refresh()} />
                    <Button variant="primary" label="JSON'u paylaş" onPress={() => void share()} />
                  </View>
                </View>

                {/* Section 4: Clearly separated Destructive Reset zone */}
                <Text style={[styles.section, styles.dangerSection, { marginTop: 10 }]}>Sıfırlama</Text>
                <View style={styles.resetBox}>
                  <View style={styles.resetHeaderRow}>
                    <LockIcon size={15} color={colors.error} />
                    <Text style={styles.resetWarningText}>
                      Bu işlemler kayıtlı verileri temizler; dikkatli kullan.
                    </Text>
                  </View>
                  {resetBlockedReason ? <Text style={styles.error}>{resetBlockedReason}</Text> : null}
                  <View style={styles.resetButtons}>
                    <Button variant="ghost" label="Ölçümü sıfırla" onPress={resetMetrics} />
                    <Button variant="ghost" label="Oyunu sıfırla" onPress={resetGame} />
                  </View>
                </View>
              </ScrollView>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: 2,
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: colors.outline,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  header: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 8,
  },
  titleRow: { flex: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexShrink: 1, fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  scroll: { flexShrink: 1 },
  scrollContent: { gap: 8, paddingBottom: 24 },
  section: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
    textTransform: 'uppercase',
  },
  dangerSection: {
    color: colors.error,
  },
  prefGroup: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  helpRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  helpRowPressed: {
    backgroundColor: colors.surfaceAlt,
  },
  helpIconWrap: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  openBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.mint,
    borderWidth: 1,
    borderColor: colors.primary,
    flexShrink: 0,
  },
  openBadgeText: { fontSize: 12, fontWeight: '800', color: colors.primary },
  prefRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  prefRowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  prefDisabled: {
    backgroundColor: colors.surfaceAlt,
  },
  soonBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.disabled,
    borderWidth: 1,
    borderColor: colors.border,
    flexShrink: 0,
  },
  soonText: { fontSize: 12, fontWeight: '700', color: colors.disabledText },
  prefText: { flex: 1, flexShrink: 1 },
  prefLabel: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: colors.text },
  devBox: {
    gap: 6,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 2,
  },
  rowLabel: { fontSize: 13, fontWeight: '600', color: colors.textMuted, flexShrink: 1 },
  rowValue: { fontSize: 13, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  muted: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.textMuted },
  error: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.error },
  devButtons: { gap: 8, marginTop: 8 },
  resetBox: {
    gap: 8,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.error,
  },
  resetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resetWarningText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: colors.error,
  },
  resetButtons: { gap: 8 },
});
