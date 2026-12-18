/* eslint-disable import/first */
/**
 * Neon-2 kabul testleri: Rehber (GuideSheet) ve Ayarlar (SettingsDebugModal) — 101 R5 & M1.
 * - 7 zorunlu konu Türkçe ve emojisiz (çizili simgelerle)
 * - canResetGameSafely: açık reklam, bekleyen çevrimdışı kazanç veya hazır olmayan M1 kayıt kapısında sıfırlamayı engeller
 * - Tek pencere (windowManager) uyumu: başka pencere açıkken 'guide' veya 'offer' üst üste açılmaz
 */
jest.mock('react-native', () => ({
  Alert: { alert: jest.fn() },
  AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Linking: { openURL: jest.fn(() => Promise.resolve(true)), canOpenURL: jest.fn(() => Promise.resolve(true)) },
  Modal: 'Modal',
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Share: { share: jest.fn() },
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
  Switch: 'Switch',
  Text: 'Text',
  View: 'View',
}));
jest.mock('@shopify/react-native-skia', () => ({
  Canvas: 'Canvas',
  Path: 'Path',
  Skia: { Path: { Polygon: jest.fn() } },
}));
jest.mock('../ui', () => ({
  Button: 'Button',
  isHapticsEnabled: () => true,
  setHapticsEnabled: jest.fn(),
}));
jest.mock('../Icons', () => ({
  ArrowUpIcon: 'ArrowUpIcon',
  AwningTabIcon: 'AwningTabIcon',
  BoltIcon: 'BoltIcon',
  ClockIcon: 'ClockIcon',
  CloseIcon: 'CloseIcon',
  CoinIcon: 'CoinIcon',
  GearIcon: 'GearIcon',
  KeyIcon: 'KeyIcon',
  LockIcon: 'LockIcon',
  MasteryIcon: 'MasteryIcon',
  StepsTabIcon: 'StepsTabIcon',
}));

import {
  GUIDE_TOPICS,
  getGuideTopicById,
  hasEmoji,
  type GuideTopicId,
} from '../GuideSheet';
import { canResetGameSafely } from '../SettingsDebugModal';
import { windowManager } from '../presentation';

const REQUIRED_TOPICS: readonly GuideTopicId[] = [
  'delivery',
  'tips',
  'priority',
  'boost_x2',
  'keys',
  'six_of_six',
];

describe('GuideSheet topics & Turkish copy (no emojis)', () => {
  it('covers all 6 required topics with non-empty Turkish copy and drawn icons', () => {
    expect(GUIDE_TOPICS.map((t) => t.id)).toEqual(REQUIRED_TOPICS);

    for (const id of REQUIRED_TOPICS) {
      const topic = getGuideTopicById(id);
      expect(topic).toBeDefined();
      expect(topic!.title.trim().length).toBeGreaterThan(0);
      expect(topic!.summary.trim().length).toBeGreaterThan(10);
      expect(topic!.detail.trim().length).toBeGreaterThan(10);
      expect(hasEmoji(topic!.title)).toBe(false);
      expect(hasEmoji(topic!.summary)).toBe(false);
      expect(hasEmoji(topic!.detail)).toBe(false);
    }
  });

  it('describes key mechanics accurately (tips 12s, priority >=2/15s, x2 600s, time warp, keys, 6/6)', () => {
    expect(getGuideTopicById('tips')?.summary).toContain('12 sn');
    expect(getGuideTopicById('priority')?.summary).toContain('2');
    expect(getGuideTopicById('priority')?.detail).toContain('15');
    expect(getGuideTopicById('boost_x2')?.summary).toContain('600 sn');
    // Zaman atlama marketten kaldırıldı (kullanıcı kararı); rehberde konu yok.
    expect(GUIDE_TOPICS.some((t) => t.title.includes('Zaman Atlama'))).toBe(false);
    expect(getGuideTopicById('keys')?.summary).toContain('20');
    expect(getGuideTopicById('keys')?.summary).toContain('6/6');
    expect(getGuideTopicById('six_of_six')?.detail).toContain('10');
    expect(getGuideTopicById('six_of_six')?.detail).toContain('25');
  });

  it('detects emojis cleanly in helper guard', () => {
    expect(hasEmoji('Nasıl oynanır? ×2 Gelir · 6/6')).toBe(false);
    expect(hasEmoji('Bahşiş 🪙')).toBe(true);
    expect(hasEmoji('Kilit 🔒')).toBe(true);
  });
});

describe('SettingsDebugModal reset safety (M1) & single-window queue compatibility', () => {
  beforeEach(() => {
    windowManager.reset();
  });

  it('blocks reset while ad is open, offline claim is pending, or M1 load gate is not ready', () => {
    const adBlocked = canResetGameSafely({ adOpen: true, pendingOffline: null, loadReady: true });
    expect(adBlocked.allowed).toBe(false);
    expect(adBlocked.reason).toContain('reklam');

    const offlineBlocked = canResetGameSafely({
      adOpen: false,
      pendingOffline: { totalEarned: 100 },
      loadReady: true,
    });
    expect(offlineBlocked.allowed).toBe(false);
    expect(offlineBlocked.reason).toContain('çevrimdışı');

    const gateBlocked = canResetGameSafely({
      adOpen: false,
      pendingOffline: null,
      loadReady: false,
    });
    expect(gateBlocked.allowed).toBe(false);
    expect(gateBlocked.reason).toContain('Kayıt hazır');

    const ok = canResetGameSafely({ adOpen: false, pendingOffline: null, loadReady: true });
    expect(ok).toEqual({ allowed: true, reason: null });
  });

  it('enforces single-window exclusion between settings, guide and offer slots', () => {
    expect(windowManager.want('settings')).toBe(true);
    expect(windowManager.want('guide')).toBe(false);
    expect(windowManager.want('offer')).toBe(false);
    expect(windowManager.getActive()).toBe('settings');

    windowManager.release('settings');
    expect(windowManager.want('guide')).toBe(true);
    expect(windowManager.getActive()).toBe('guide');

    // System window (ad) preempts guide; releasing ad restores guide cleanly
    expect(windowManager.want('ad')).toBe(true);
    expect(windowManager.getActive()).toBe('ad');
    windowManager.release('ad');
    expect(windowManager.getActive()).toBe('guide');
    windowManager.release('guide');
    expect(windowManager.getActive()).toBeNull();
  });
});
