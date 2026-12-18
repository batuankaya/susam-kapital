/**
 * Ziyaretçi teklifi penceresi (73 §4, 79, 95 #1/#4/#8).
 *
 * - Kendiliğinden açılmaz; yalnız kapıdaki ziyaretçiye dokununca açılır (BusinessesScreen offerId'yi tutar).
 * - İki tür: nakit (türsüz eski teklif de nakit) ve "10 dk ×2 gelir" (rewardCash = 0 geçerli).
 *   Para kontrolü yalnız nakit türünde yapılır; ×2 penceresini gizlemez.
 * - Reklam yalnız geliş ve beklemede başlar; son 2 sn "ayrılıyor" (başlatma kapalı).
 * - Reklam sürerken bu pencere gizlenir (`busy`): reklam kökte düz görünümdür, aynı anda iki yerel
 *   Modal olmaz. Sabit gecikme yok; geçişi `acceptOfferer` çözülmesi belirler.
 * - Başarıda pencere kapanır. Erken kapat/geri iptal sayılır: pencere kendiliğinden yeniden açılmaz,
 *   ziyaretçi süre bitmedikçe tekrar dokunulabilir. Gerçek hatada hata metniyle geri gelir.
 */
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { formatCurrency } from '../engine/format';
import {
  OFFER_TAPPABLE_SEC,
  describeOfferReward,
  isBoostOffer,
  offerBoostMinutes,
  type OfferRewardShape,
} from '../services/rewardFlow';
import { ClockIcon, CoinIcon } from './Icons';
import { colors, radius } from './theme';
import { Button, haptic, Sheet } from './ui';
import { useTur3Actions, useTur3Snapshot, type Tur3OffererState } from './tur3Contract';

export interface OffererModalProps {
  visible: boolean;
  onClose: () => void;
}

/** Ziyaretin toplam süresi (aktif sn). Kalan süre bu değerden büyükse hâlâ geliş/bekleme evresindeyiz. */
const OFFER_VISIT_SEC = 25;

export function OffererModal({ visible, onClose }: OffererModalProps) {
  const snap = useTur3Snapshot();
  const actions = useTur3Actions();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const offer: Tur3OffererState & OfferRewardShape = snap.offerer;
  const boost = isBoostOffer(offer);
  // Nakit türünde tutar zorunlu; ×2 için rewardCash = 0 geçerli ve pencereyi gizlemez.
  const canShow =
    visible && offer.visible && offer.offerId !== null && (boost || offer.rewardCash > 0);
  if (!canShow || !offer.offerId) return null;

  const offerId = offer.offerId;
  const remaining = Math.max(0, Math.ceil(offer.remainingSec));
  const startable = remaining > OFFER_VISIT_SEC - OFFER_TAPPABLE_SEC;
  const rewardText = describeOfferReward(offer);
  const minutes = offerBoostMinutes(offer);

  const handleAccept = async () => {
    if (inFlightRef.current || busy || !startable) return;
    inFlightRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const res = await actions.acceptOfferer(offerId);
      if (res.ok) {
        haptic('success');
        AccessibilityInfo.announceForAccessibility(
          boost
            ? `${minutes} dakika iki kat gelir etkinleştirildi.`
            : `Teklif ödülü alındı: ${formatCurrency(offer.rewardCash)} eklendi.`,
        );
        onClose();
      } else if (res.reason === 'cancelled') {
        // Erken kapat/geri: ödül yok, pencere yeniden açılmaz; ziyaretçiye tekrar dokunulabilir.
        AccessibilityInfo.announceForAccessibility('Reklam tamamlanmadı, ödül verilmedi.');
        onClose();
      } else if (res.reason === 'busy') {
        setNotice('Başka bir reklam işlemi sürüyor. Birazdan tekrar dene.');
      } else if (res.reason === 'save_failed') {
        // Ödül işlendi ama yazma doğrulanmadı: aynı kimlikle yalnız kayıt doğrulanır, yeni reklam istenmez.
        setNotice('Kaydı doğrulayamadık. Tekrar dene.');
      } else {
        setNotice('Teklif şu an tamamlanamadı. Süre bitmeden tekrar deneyebilir veya geçebilirsin.');
      }
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  };

  const handlePass = () => {
    if (busy) return;
    actions.dismissOfferer(offerId);
    onClose();
  };

  const acceptLabel = boost
    ? snap.removeAds
      ? 'Etkinleştir'
      : 'İzle ve etkinleştir'
    : snap.removeAds
      ? `Al · ${rewardText}`
      : 'Reklam izle ve parayı al';

  return (
    <Sheet visible={!busy} onClose={onClose} dismissable={!busy}>
      <View style={styles.iconWrap}>
        {boost ? <ClockIcon size={30} color={colors.gold} /> : <CoinIcon size={32} />}
      </View>
      <Text style={styles.title}>Mahalle Esnafı Teklifi</Text>
      <Text style={styles.sub}>
        {startable ? `Kapıda bekliyor · ${remaining} sn kaldı` : 'Ziyaretçi ayrılıyor'}
      </Text>

      <View style={styles.rewardBox}>
        <Text style={styles.rewardLabel}>{boost ? 'Süreli destek' : 'Nakit teklif'}</Text>
        <Text style={styles.rewardValue} accessibilityLabel={boost ? `${minutes} dakika iki kat gelir` : undefined}>
          {rewardText}
        </Text>
        {boost ? (
          <Text style={styles.rewardHint}>Süre boyunca tüm tariflerin geliri iki katına çıkar.</Text>
        ) : null}
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <View style={styles.actions}>
        <Button
          noHaptic
          variant="affordable"
          showArrow
          disabled={busy || !startable}
          label={acceptLabel}
          onPress={() => void handleAccept()}
        />
        <Button variant="ghost" disabled={busy} label="Geç" onPress={handlePass} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignSelf: 'center',
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text, textAlign: 'center', marginTop: 10 },
  sub: { fontSize: 12, fontWeight: '700', color: colors.copper, textAlign: 'center', marginTop: 4 },
  rewardBox: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.mint,
    borderWidth: 1.5,
    borderColor: colors.success,
    alignItems: 'center',
  },
  rewardLabel: { fontSize: 12, fontWeight: '700', color: colors.success },
  rewardValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.success,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  rewardHint: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.success, marginTop: 4, textAlign: 'center' },
  notice: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
  actions: { gap: 8, marginTop: 14 },
});
