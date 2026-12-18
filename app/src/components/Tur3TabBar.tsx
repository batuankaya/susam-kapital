/**
 * Tur 3 Bottom Navigation Bar (73 & 75: Avlu, Dünya, Koleksiyon, Dükkân).
 * Replaces "Şehir" with "Dünya" and keeps >= 44x44 pt touch targets.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from './theme';
import { haptic } from './ui';
import {
  AwningTabIcon,
  BundleTabIcon,
  CollectionTabIcon,
  WorldTabIcon,
} from './Icons';

export type Tur3TabId = 'courtyard' | 'world' | 'collection' | 'shop';

export interface Tur3TabBadges {
  world?: boolean;
  collection?: boolean;
  shop?: boolean;
  packRibbon?: boolean;
}

export const TUR3_TABS: readonly { id: Tur3TabId; label: string }[] = [
  { id: 'courtyard', label: 'Avlu' },
  { id: 'world', label: 'Dünya' },
  { id: 'collection', label: 'Koleksiyon' },
  { id: 'shop', label: 'Dükkân' },
] as const;

export const TUR3_OVERLAY_TITLES: Record<Exclude<Tur3TabId, 'courtyard'>, string> = {
  world: 'Dünya',
  collection: 'Koleksiyon',
  shop: 'Dükkân',
};

function Tur3TabIcon({ id, active, size }: { id: Tur3TabId; active: boolean; size: number }) {
  switch (id) {
    case 'courtyard':
      return <AwningTabIcon size={size} active={active} />;
    case 'world':
      return <WorldTabIcon size={size} active={active} />;
    case 'collection':
      return <CollectionTabIcon size={size} active={active} />;
    case 'shop':
      return <BundleTabIcon size={size} active={active} />;
  }
}

export function Tur3TabBar({
  tab,
  onChange,
  badges = {},
  compact,
}: {
  tab: Tur3TabId;
  onChange: (t: Tur3TabId) => void;
  badges?: Tur3TabBadges;
  compact?: boolean;
}) {
  return (
    <View style={[styles.tabBar, compact && styles.tabBarCompact]}>
      {TUR3_TABS.map((t) => {
        const active = t.id === tab;
        const showRibbon = t.id === 'shop' && Boolean(badges.packRibbon);
        const dot =
          (t.id === 'world' && Boolean(badges.world)) ||
          (t.id === 'collection' && Boolean(badges.collection)) ||
          (t.id === 'shop' && !showRibbon && Boolean(badges.shop));
        return (
          <Pressable
            key={t.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={showRibbon ? `${t.label}, Başlangıç Paketi mevcut` : t.label}
            style={[
              styles.tabItem,
              compact && styles.tabItemCompact,
              active && styles.tabItemActive,
            ]}
            onPress={() => {
              haptic('light');
              onChange(t.id);
            }}
          >
            {active ? <View style={styles.tabTopLine} /> : null}
            <View style={styles.tabIconWrap}>
              <Tur3TabIcon id={t.id} active={active} size={compact ? 22 : 24} />
              {dot ? <View style={styles.dot} /> : null}
              {showRibbon ? (
                <View style={styles.ribbon}>
                  <Text style={styles.ribbonText} numberOfLines={1}>
                    Paket
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { height: 56, flexDirection: 'row', alignItems: 'stretch' },
  tabBarCompact: { height: 48 },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 44,
    position: 'relative',
  },
  tabItemCompact: { minHeight: 44 },
  tabItemActive: { backgroundColor: colors.mint },
  tabTopLine: {
    position: 'absolute',
    top: 0,
    left: 6,
    right: 6,
    height: 3,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: colors.primary,
  },
  tabIconWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  tabLabel: { fontSize: 12, lineHeight: 14, color: colors.textMuted, marginTop: 2, fontWeight: '600' },
  tabLabelActive: { color: colors.primaryDark, fontWeight: '800' },
  dot: {
    position: 'absolute',
    top: -2,
    right: -7,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: colors.copper,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  ribbon: {
    position: 'absolute',
    top: -5,
    right: -18,
    height: 13,
    paddingHorizontal: 4,
    borderRadius: 6,
    backgroundColor: colors.copper,
    borderWidth: 1,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ribbonText: { color: colors.onPrimary, fontSize: 8, lineHeight: 10, fontWeight: '800' },
});
