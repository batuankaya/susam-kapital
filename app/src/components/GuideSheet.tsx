import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ArrowUpIcon,
  AwningTabIcon,
  BoltIcon,
  ClockIcon,
  CloseIcon,
  CoinIcon,
  KeyIcon,
  MasteryIcon,
  StepsTabIcon,
} from './Icons';
import { colors, radius } from './theme';
import { useWindowSlot } from './presentation';
import { Button } from './ui';

export type GuideTopicId =
  | 'delivery'
  | 'tips'
  | 'priority'
  | 'boost_x2'
  | 'time_warp'
  | 'keys'
  | 'six_of_six';

export type GuideIconKind = 'awning' | 'coin' | 'bolt' | 'clock' | 'steps' | 'key' | 'mastery';

export interface GuideTopic {
  id: GuideTopicId;
  title: string;
  summary: string;
  detail: string;
  icon: GuideIconKind;
}

export const GUIDE_TOPICS: readonly GuideTopic[] = [
  {
    id: 'delivery',
    title: 'Teslim',
    summary: 'Şef hazırlar, bankoya bırakır, garson masaya taşır ve gelir kasaya akar.',
    detail:
      'Mutfaktaki standa dokunarak tarifi yerinde 1 seviye geliştirebilirsin. Toplu alımlar ve ekip yükseltmeleri alt panelden yapılır.',
    icon: 'awning',
  },
  {
    id: 'tips',
    title: 'Bahşiş',
    summary: 'Her 5 teslimde masada 12 sn kalan bir bahşiş çıkar.',
    detail:
      'Masadaki bahşişe dokunduğunda tutar doğrudan kasaya eklenir. Süresi dolmadan toplamayı unutma.',
    icon: 'coin',
  },
  {
    id: 'priority',
    title: 'Öncelik',
    summary: 'En az 2 bekleyen sipariş varken bir siparişi öne alabilirsin.',
    detail:
      'Öncelik verdiğin sipariş sıranın başına geçer. Her kullanım arasında 15 aktif sn bekleme süresi vardır.',
    icon: 'bolt',
  },
  {
    id: 'boost_x2',
    title: '×2 Gelir',
    summary:
      'Ziyaretçinin sunduğu ×2 desteği 10 dakika (600 sn) boyunca yalnız teslim gelirini ikiye katlar.',
    detail:
      'Bu geçici destek pişirme ve yürüme hızını değiştirmez; süresi dolduğunda standart gelire dönülür.',
    icon: 'clock',
  },
  {
    id: 'keys',
    title: 'Anahtarlar',
    summary:
      'Bakır anahtar ilk 20 teslimde, ardından her 100 teslimde kazanılır. Çini anahtar şehirde 6/6 tamamlayınca verilir.',
    detail:
      'Kazandığın bakır ve çini anahtarları Koleksiyon kutularını açmak için kullanabilirsin.',
    icon: 'key',
  },
  {
    id: 'six_of_six',
    title: '6/6 Tamamlama',
    summary: 'Altı tarifin hepsini 25. seviyeye çıkararak şehri tamamla.',
    detail:
      'Her tarif 10. seviyede ×2 tabak değeri ve sonraki tarifi açar; 25. seviyede ×3 değer ve ustalık puanı kazandırır.',
    icon: 'mastery',
  },
] as const;

const EMOJI_PATTERN = /[\p{Extended_Pictographic}\uFE0F]/u;

export function hasEmoji(text: string): boolean {
  return EMOJI_PATTERN.test(text);
}

export function getGuideTopicById(id: GuideTopicId): GuideTopic | undefined {
  return GUIDE_TOPICS.find((topic) => topic.id === id);
}

function TopicIcon({ kind }: { kind: GuideIconKind }) {
  switch (kind) {
    case 'awning':
      return <AwningTabIcon size={22} active />;
    case 'coin':
      return <CoinIcon size={22} />;
    case 'bolt':
      return <BoltIcon size={22} color={colors.gold} />;
    case 'clock':
      return <ClockIcon size={22} color={colors.primary} />;
    case 'steps':
      return <StepsTabIcon size={22} active />;
    case 'key':
      return <KeyIcon size={22} variant="copper" />;
    case 'mastery':
      return <MasteryIcon size={22} color={colors.sesame} />;
  }
}

export interface GuideContentProps {
  onClose: () => void;
  onBack?: () => void;
  initialTopic?: GuideTopicId;
}

export function GuideContent({ onClose, onBack, initialTopic }: GuideContentProps) {
  return (
    <View style={styles.contentWrap}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Ayarlara dön"
              style={styles.backBtn}
            >
              <View style={styles.backArrow}>
                <ArrowUpIcon size={16} color={colors.text} />
              </View>
            </Pressable>
          ) : null}
          <AwningTabIcon size={20} active />
          <Text style={styles.title}>Nasıl oynanır?</Text>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Kapat"
          style={styles.closeBtn}
        >
          <CloseIcon size={18} color={colors.text} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {GUIDE_TOPICS.map((topic) => {
          const isHighlighted = initialTopic === topic.id;
          return (
            <View
              key={topic.id}
              style={[styles.topicCard, isHighlighted && styles.topicCardHighlighted]}
            >
              <View style={[styles.iconBadge, isHighlighted && styles.iconBadgeHighlighted]}>
                <TopicIcon kind={topic.icon} />
              </View>
              <View style={styles.topicBody}>
                <Text style={styles.topicTitle}>{topic.title}</Text>
                <Text style={styles.topicSummary}>{topic.summary}</Text>
                <Text style={styles.topicDetail}>{topic.detail}</Text>
              </View>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <Button variant="primary" label="Anladım" onPress={onBack ?? onClose} />
      </View>
    </View>
  );
}

export interface GuideSheetProps {
  visible: boolean;
  onClose: () => void;
  initialTopic?: GuideTopicId;
}

export function GuideSheet({ visible, onClose, initialTopic }: GuideSheetProps) {
  const slotActive = useWindowSlot('guide', visible);
  if (!slotActive) return null;
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          <GuideContent onClose={onClose} initialTopic={initialTopic} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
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
  contentWrap: {
    flexShrink: 1,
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
  titleRow: {
    flex: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flexShrink: 1,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '800',
    color: colors.text,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -10,
  },
  backArrow: {
    transform: [{ rotate: '-90deg' }],
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -10,
  },
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 10,
    paddingVertical: 4,
    paddingBottom: 12,
  },
  topicCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  topicCardHighlighted: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.mint,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconBadgeHighlighted: {
    backgroundColor: colors.surface,
    borderColor: colors.primary,
  },
  topicBody: {
    flex: 1,
    flexShrink: 1,
    gap: 3,
  },
  topicTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: colors.text,
  },
  topicSummary: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.text,
  },
  topicDetail: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
    color: colors.textMuted,
  },
  footer: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
