/**
 * 95 #8 / #1 / #4: ad presentation. The jest env has no React renderer, so this checks
 *  (a) the ad service contract the overlay renders (reward text, one-tap settle, stale ids),
 *  (b) structural guards on the UI sources that decide which native windows can coexist:
 *      the ad is a plain root view (never a second native Modal), the offer/offline windows hide
 *      while an ad runs and come back only through an explicit state change, and the old HUD
 *      ×2 entry and its texts are gone.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

// No @types/node in this project: minimal local typings for the two helpers used.
declare const __dirname: string;
const fs = require('fs') as { readFileSync(file: string, encoding: 'utf8'): string };
const path = require('path') as { resolve(...p: string[]): string; join(...p: string[]): string };

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
/** Source without comments, so guards check code, not prose. */
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 5, 1, 12));
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('ad service contract used by the overlay', () => {
  function load() {
    jest.resetModules();
    const { adService } = require('../mockAds') as typeof import('../mockAds');
    let current: import('../mockAds').ActiveAd | null = null;
    const seen: (import('../mockAds').ActiveAd | null)[] = [];
    adService.subscribe((ad) => {
      current = ad;
      seen.push(ad);
    });
    return { adService, ad: () => current, seen };
  }

  test('overlay receives the real reward text and is cleared on a single finish', async () => {
    const { adService, ad } = load();
    const p = adService.showRewarded('offer_man', { rewardLabel: '10 dk ×2 gelir' });
    expect(ad()).toMatchObject({ placement: 'offer_man', rewardLabel: '10 dk ×2 gelir' });
    expect(adService.hasActiveAd()).toBe(true);
    await jest.advanceTimersByTimeAsync(3_100);
    adService.finish(ad()!.id, true);
    expect(ad()).toBeNull();
    expect(adService.hasActiveAd()).toBe(false);
    await expect(p).resolves.toMatchObject({ rewarded: true });
  });

  test('without a label the overlay falls back to the placement text (no label stored)', () => {
    const { adService, ad } = load();
    void adService.showRewarded('offline_x2');
    expect(ad()?.rewardLabel).toBeNull();
  });

  test('one tap on "Kapat" or back (finish false) settles the ad once; stale ids are ignored', async () => {
    const { adService, ad } = load();
    const p1 = adService.showRewarded('offer_man');
    const id1 = ad()!.id;
    adService.finish(id1, false);
    await expect(p1).resolves.toMatchObject({ rewarded: false, outcome: 'cancelled', cancelledReason: 'closed_early' });
    const p2 = adService.showRewarded('offer_man');
    const id2 = ad()!.id;
    adService.finish(id1, true); // late callback of the first ad
    expect(ad()?.id).toBe(id2);
    adService.finish(id2, false);
    adService.finish(id2, false); // double tap
    await expect(p2).resolves.toMatchObject({ rewarded: false });
    expect(adService.hasActiveAd()).toBe(false);
  });

  test('a second ad is refused while one is open (never two overlays)', async () => {
    const { adService, ad } = load();
    void adService.showRewarded('offer_man');
    await expect(adService.showRewarded('offline_x2')).resolves.toMatchObject({ outcome: 'busy' });
    adService.finish(ad()!.id, false);
  });
});

describe('window coexistence (95 #8)', () => {
  const overlay = code('src/components/AdOverlay.tsx');
  const offerer = code('src/components/OffererModal.tsx');
  const offline = code('src/components/OfflineModal.tsx');
  const app = code('App.tsx');

  test('the ad overlay is not a native Modal and closes with hardware back', () => {
    expect(overlay).not.toMatch(/\bModal\b/);
    expect(overlay).toMatch(/BackHandler\.addEventListener\('hardwareBackPress'/);
    expect(overlay).toMatch(/adService\.finish\(adId, false\)/);
  });

  test('App mounts the overlay once, outside the safe-area view', () => {
    expect(app.match(/<AdOverlay \/>/g)).toHaveLength(1);
    const safeEnd = app.indexOf('</SafeAreaView>');
    expect(app.indexOf('<AdOverlay />')).toBeGreaterThan(safeEnd);
  });

  test('offer and offline windows hide while their ad runs (busy), without timers', () => {
    expect(offerer).toMatch(/<Sheet visible=\{!busy\}/);
    expect(offline).toMatch(/<Sheet visible=\{!busy\}/);
    expect(offerer).not.toMatch(/setTimeout|setInterval/);
    expect(offline).not.toMatch(/setTimeout|setInterval/);
    expect(overlay).not.toMatch(/setTimeout/);
  });

  test('offer window: cancel closes it for good (no auto reopen), success closes it', () => {
    expect(offerer).toMatch(/res\.reason === 'cancelled'[\s\S]*?onClose\(\);/);
    expect(offerer).toMatch(/if \(res\.ok\) \{[\s\S]*?onClose\(\);/);
  });

  test('offline window keeps both choices after a cancelled ad', () => {
    expect(offline).toMatch(/`Topla · \$\{formatCurrency/);
    expect(offline).toMatch(/claimOfflineDurable/);
    expect(offline).not.toMatch(/analytics\.track\('offline_claimed'/);
    expect(offline).toMatch(/Temel kazancını hemen toplayabilir/);
  });

  test('BusinessesScreen keeps the tapped offerId and opens only on a tap', () => {
    const screen = code('src/screens/BusinessesScreen.tsx');
    // Structural: the tapped id is carried by an OPEN_OFFERER action (or the root callback) and the
    // window only opens from a tap handler; no code path opens it from an effect or timer.
    expect(screen).toMatch(/type: 'OPEN_OFFERER'; offerId: string/);
    expect(screen).toMatch(/dispatch\(\{ type: 'OPEN_OFFERER', offerId: id \}\)/);
    expect(screen).toMatch(/onOpenOfferer\(id\)/);
    expect(screen.match(/OPEN_OFFERER/g)!.length).toBeLessThanOrEqual(5);
    expect(screen).not.toMatch(/useEffect\([^)]*OPEN_OFFERER/);
  });
});

describe('HUD ×2 entry removed (95 #1/#4)', () => {
  const banner = code('src/components/QuestBanner.tsx');

  test('QuestBanner has no ×2 button, lock/preview sheet, header event or direct ad call', () => {
    expect(banner).not.toMatch(/watchAdFor|watchRewarded|trackAdOfferShown|\bSheet\b|LockIcon|openModal/);
    expect(banner).not.toMatch(/'header'/);
    expect(banner).not.toMatch(/Reklam izle|Tekrar dene|8 saat/);
    expect(banner).toMatch(/claimQuest/);
    expect(banner).toMatch(/emitDiamondFlight/);
    // passive countdown only while the support is active
    expect(banner).toMatch(/boostLeft > 0 \?/);
    expect(banner).not.toMatch(/boostPill[\s\S]{0,200}onPress/);
  });

  test('no user-visible old reward texts remain in the owned UI', () => {
    for (const f of [
      'src/components/AdOverlay.tsx',
      'src/components/OffererModal.tsx',
      'src/components/OfflineModal.tsx',
      'src/components/QuestBanner.tsx',
    ]) {
      const src = read(f);
      expect(src).not.toMatch(/\+2 saat/);
      expect(src).not.toMatch(/Müşteri akını/);
    }
  });

  test('offer window texts: ×2 labels and actions', () => {
    const offerer = code('src/components/OffererModal.tsx');
    expect(offerer).toMatch(/'İzle ve etkinleştir'/);
    expect(offerer).toMatch(/'Etkinleştir'/);
    expect(offerer).toMatch(/label="Geç"/);
    const flow = require('../rewardFlow') as typeof import('../rewardFlow');
    expect(flow.describeOfferReward({ rewardKind: 'income_boost_x2', rewardCash: 0, boostSec: 600 })).toBe('10 dk ×2 gelir');
    // amount only for cash
    expect(offerer).toMatch(/boost \|\| offer\.rewardCash > 0/);
  });
});

describe('visitor tap window (95 #4)', () => {
  test('only the first 23 s of the 25 s visit may start an ad', () => {
    const flow = require('../rewardFlow') as typeof import('../rewardFlow');
    expect(flow.OFFER_TAPPABLE_SEC).toBe(23);
    // remainingSec is ceil(25 - elapsed): startable when > 2
    const startable = (elapsed: number) => Math.ceil(25 - elapsed) > 25 - flow.OFFER_TAPPABLE_SEC;
    expect(startable(0)).toBe(true);
    expect(startable(22.9)).toBe(true);
    expect(startable(23)).toBe(false);
    expect(startable(24.9)).toBe(false);
  });
});
