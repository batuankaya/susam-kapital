import { FULL_CONTENT_CONFIG } from './src/config/content';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { useAppActive, useGameLifecycle } from './src/hooks/useGameLifecycle';
import { retryLoad, setCourtyardVisibility, useGameStore } from './src/store/useGameStore';
import { isStarterPackActive } from './src/engine/offline';
import { getQuestGuidance, getQuestProgress } from './src/engine/quests';
import { HeaderBar } from './src/components/HeaderBar';
import { QuestModal } from './src/components/QuestModal';
import { OfflineModal } from './src/components/OfflineModal';
import { StarterPackModal } from './src/components/StarterPackModal';
import { SettingsDebugModal } from './src/components/SettingsDebugModal';
import { AdOverlay } from './src/components/AdOverlay';
import { DiamondFlightLayer } from './src/components/DiamondFlightLayer';
import { Tur3StoreProvider } from './src/components/Tur3StoreProvider';
import {
  Tur3TabBar,
  TUR3_OVERLAY_TITLES,
  type Tur3TabId,
} from './src/components/Tur3TabBar';
import { BusinessesScreen } from './src/screens/BusinessesScreen';
import { WorldScreen } from './src/screens/WorldScreen';
import { CollectionScreen } from './src/screens/CollectionScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { analytics } from './src/services/analytics';
import { colors, radius } from './src/components/theme';
import { OverlayPage } from './src/components/ui';
import { computeChromeLayout } from './src/room/layout';
import { adService } from './src/services/mockAds';
import { hasUnsettledOfferReward } from './src/services/rewardFlow';
import { useTur3Actions } from './src/components/tur3Contract';
import type { CourtyardSubTab } from './src/components/CourtyardPanel';
import type { RecipeSlot } from './src/components/tur3Contract';
import {
  TX_VERIFY_FAILED_TEXT,
  txFailureMessage,
  computeCourtyardGate,
  publishCourtyardGate,
  reportUnsettledOffer,
  resolveQuestRoute,
  rootTx,
  useActiveWindow,
  useRootTxFailure,
  windowManager,
  windowSettleDelayMs,
  type LocalWindowId,
  type QuestRoute,
  type WindowId,
} from './src/components/presentation';

type OverlayTab = Exclude<Tur3TabId, 'courtyard'>;

/** Tab badges derived read-only from store state (no money mutation). */
function useTabBadges() {
  return useGameStore(
    useShallow((s) => ({
      world: s.mastery.availablePoints > 0,
      collection: s.collection.copperKeys + s.collection.ciniKeys > 0,
      shop: false,
      packRibbon: isStarterPackActive(s, Date.now()),
    })),
  );
}

/** Sistem pencerelerini (reklam, bekleyen alacak, başlangıç paketi) tek sıraya bağlar. */
function useSystemWindows(ready: boolean) {
  const pendingOffline = useGameStore((s) => s.pendingOffline !== null);
  const starterWanted = useGameStore((s) => s.starterPack.modalVisible);
  useEffect(
    () =>
      adService.subscribe((ad) => {
        if (ad) windowManager.want('ad');
        else windowManager.release('ad');
      }),
    [],
  );
  useEffect(() => {
    if (ready && pendingOffline) windowManager.want('offline');
    else windowManager.release('offline');
  }, [ready, pendingOffline]);
  useEffect(() => {
    if (ready && starterWanted) windowManager.want('starter');
    else windowManager.release('starter');
  }, [ready, starterWanted]);
}

/**
 * Teklif ödülü yazılamadıysa (offer.visible düşse bile) kökte "Kaydı doğrulayamadık. Tekrar dene."
 * kalır; yeniden deneme AYNI offerId ile acceptOfferer çağırır (yeni reklam/ödeme istemez).
 */
function useUnsettledOfferWatch(ready: boolean) {
  const actions = useTur3Actions();
  const offerId = useGameStore((s) => s.service.activeOffer?.offerId ?? null);
  const lastIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (offerId) lastIdRef.current = offerId;
  }, [offerId]);
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      const id = lastIdRef.current;
      if (!id || !hasUnsettledOfferReward(id)) return;
      reportUnsettledOffer(id, (oid) => actions.acceptOfferer(oid));
    };
    check();
    const t = setInterval(check, 1000);
    return () => clearInterval(t);
  }, [ready, actions]);
}

/** Native Modal'lar arası geçişte kısa boşluk: iki pencere aynı anda sunulmaz. */
function useSettledWindow(active: WindowId | null): WindowId | null {
  const [settled, setSettled] = useState<WindowId | null>(active);
  const prevRef = useRef<WindowId | null>(active);
  useEffect(() => {
    const delay = windowSettleDelayMs(prevRef.current, active);
    prevRef.current = active;
    // Önce eski pencere kapanır (null), boşluktan sonra yenisi bağlanır.
    const t = setTimeout(() => setSettled(active), delay);
    if (delay > 0) {
      const t0 = setTimeout(() => setSettled(null), 0);
      return () => {
        clearTimeout(t0);
        clearTimeout(t);
      };
    }
    return () => clearTimeout(t);
  }, [active]);
  return settled;
}

function Game() {
  const { ready } = useGameLifecycle();
  const appActive = useAppActive();
  useSystemWindows(ready);
  useUnsettledOfferWatch(ready);
  const activeWindow = useActiveWindow();
  const shownWindow = useSettledWindow(activeWindow);
  const txFailure = useRootTxFailure();
  const [subTab, setSubTab] = useState<CourtyardSubTab>('upgrades');
  const [slot, setSlot] = useState<RecipeSlot>(1);
  const [focusedTable, setFocusedTable] = useState<number | null>(null);

  const openLocal = useCallback((id: LocalWindowId) => {
    windowManager.want(id);
  }, []);
  const closeLocal = useCallback((id: LocalWindowId) => {
    windowManager.release(id);
  }, []);
  const [tab, setTab] = useState<Tur3TabId>('courtyard');
  const [safeH, setSafeH] = useState(0);
  const [shopDiamondsReq, setShopDiamondsReq] = useState(0);
  const loadError = useGameStore((s) => s.loadError);
  const questClaimable = useGameStore((s) => getQuestProgress(s).isComplete);
  const [retrying, setRetrying] = useState(false);
  const badges = useTabBadges();
  const [scrollOffsets] = useState<Record<OverlayTab, number>>(() => ({
    world: 0,
    collection: 0,
    shop: 0,
  }));

  const chrome = computeChromeLayout(safeH);
  const overlayOpen = tab !== 'courtyard';
  const gate = computeCourtyardGate({
    ready: ready && !loadError,
    appActive,
    courtyardTabActive: !overlayOpen,
    windowActive: activeWindow,
    layoutReady: safeH > 0,
  });
  useEffect(() => {
    publishCourtyardGate(gate);
    setCourtyardVisibility({ drawable: gate.drawable, offerEligible: gate.offerEligible });
  }, [gate.drawable, gate.offerEligible, gate.reachable, gate.reason]); // eslint-disable-line react-hooks/exhaustive-deps

  const routeQuest = useCallback(
    (r: QuestRoute) => {
      closeLocal('quest');
      setTab(r.tab);
      if (r.tab === 'courtyard') {
        setSubTab(r.section);
        if (r.slot) setSlot(r.slot);
        setFocusedTable(r.tableIndex ?? null);
      }
    },
    [closeLocal],
  );
  const onQuestNavigate = useCallback(() => {
    const st = useGameStore.getState();
    const g = getQuestGuidance(st, FULL_CONTENT_CONFIG);
    const route = resolveQuestRoute({
      destination: g.destination,
      tablesOwned: st.service.tablesOwned,
      maxTables: 4,
      travelClosed: g.travelClosed,
      complete: getQuestProgress(st).isComplete,
    });
    if (route) routeQuest(route);
  }, [routeQuest]);
  const row1H = chrome.compact ? 44 : 48;
  const overlayMaxH = safeH > 0 ? Math.max(240, safeH - (row1H + chrome.tabH)) : 500;

  const scrollProps = (key: OverlayTab) => ({
    getInitialScrollY: () => scrollOffsets[key],
    onScrollY: (y: number) => {
      scrollOffsets[key] = y;
    },
  });

  if (loadError) {
    return (
      <View style={styles.loading}>
        <Text style={styles.errTitle}>Kayıt şu an okunamadı</Text>
        <Text style={styles.errBody}>İlerlemen güvende, üzerine yazılmadı. Tekrar deneyelim.</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.retry}
          disabled={retrying}
          onPress={async () => {
            setRetrying(true);
            try {
              await retryLoad();
            } finally {
              setRetrying(false);
            }
          }}
        >
          {retrying ? <ActivityIndicator color="#fff" /> : <Text style={styles.retryText}>Tekrar dene</Text>}
        </Pressable>
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.appRoot}>
      <SafeAreaView
        style={styles.root}
        edges={['top', 'bottom', 'left', 'right']}
        onTouchStart={() => useGameStore.getState().recordInteraction()}
      >
        <View
          style={styles.safeInner}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            setSafeH((prev) => (Math.abs(prev - h) < 1 ? prev : h));
          }}
        >
          <HeaderBar
            compact={chrome.compact}
            onOpenSettings={() => openLocal('settings')}
            onOpenShopDiamonds={() => {
              setTab('shop');
              setShopDiamondsReq((n) => n + 1);
              analytics.track('shop_viewed', { source: 'diamond_hud' });
            }}
            onOpenWorld={() => setTab('world')}
            onOpenQuests={() => openLocal('quest')}
            questClaimable={questClaimable}
          />

          <View style={styles.body}>
            <View
              style={styles.roomLayer}
              accessibilityElementsHidden={overlayOpen}
              importantForAccessibility={overlayOpen ? 'no-hide-descendants' : 'auto'}
              pointerEvents={overlayOpen ? 'none' : 'auto'}
            >
              <BusinessesScreen
                compact={chrome.compact}
                roomVisible={gate.drawable}
                selectedSlot={slot}
                onSelectSlot={setSlot}
                subTab={subTab}
                onSubTabChange={setSubTab}
                focusedTableIndex={focusedTable}
                onClearFocusedTable={() => setFocusedTable(null)}
              />
            </View>

            {overlayOpen ? (
              <OverlayPage
                title={TUR3_OVERLAY_TITLES[tab]}
                onClose={() => setTab('courtyard')}
                maxHeight={overlayMaxH}
              >
                {tab === 'world' ? <WorldScreen {...scrollProps('world')} onMoved={() => setTab('courtyard')} /> : null}
                {tab === 'collection' ? <CollectionScreen {...scrollProps('collection')} /> : null}
                {tab === 'shop' ? (
                  <ShopScreen focusDiamondsReq={shopDiamondsReq} {...scrollProps('shop')} />
                ) : null}
              </OverlayPage>
            ) : null}
          </View>

          <View style={styles.tabWrap}>
            <Tur3TabBar
              tab={tab}
              compact={chrome.compact}
              badges={badges}
              onChange={(t) => {
                setTab(t);
                if (t === 'shop') analytics.track('shop_viewed', { source: 'tab' });
              }}
            />
          </View>
        </View>

        <DiamondFlightLayer />
        {txFailure ? (
          <View style={styles.txBanner} accessibilityRole="alert" accessible>
            <Text style={styles.txText}>{txFailureMessage(txFailure)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={TX_VERIFY_FAILED_TEXT}
              style={styles.txBtn}
              onPress={() => void rootTx.retry(txFailure.id)}
            >
              <Text style={styles.txBtnText}>Tekrar dene</Text>
            </Pressable>
          </View>
        ) : null}
        {/* Tek pencere: yalnız sıradaki etkin pencere bağlanır (reklam > alacak > paket > yerel). */}
        {shownWindow === 'offline' ? <OfflineModal /> : null}
        {shownWindow === 'starter' ? <StarterPackModal /> : null}
        {shownWindow === 'quest' ? (
          <QuestModal visible onClose={() => closeLocal('quest')} onNavigate={onQuestNavigate} />
        ) : null}
        {shownWindow === 'settings' ? (
          <SettingsDebugModal visible onClose={() => closeLocal('settings')} />
        ) : null}
      </SafeAreaView>
      {/* Ad is a plain root view, not a native Modal: never a second native window over offer/offline (95 #8). */}
      <AdOverlay />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Tur3StoreProvider>
        <Game />
      </Tur3StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  appRoot: { flex: 1 },
  root: { flex: 1, backgroundColor: colors.surface },
  safeInner: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, position: 'relative' },
  roomLayer: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  errTitle: { fontSize: 20, fontWeight: '900', color: colors.text },
  errBody: { fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: 6, marginHorizontal: 32 },
  retry: {
    marginTop: 20,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 28,
    paddingVertical: 14,
    minHeight: 48,
    minWidth: 160,
    alignItems: 'center',
  },
  retryText: { color: colors.onPrimary, fontWeight: '800', fontSize: 16 },
  txBanner: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 96,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.error,
    gap: 8,
  },
  txText: { fontSize: 14, fontWeight: '700', color: colors.text },
  txBtn: {
    minHeight: 44,
    alignSelf: 'flex-start',
    paddingHorizontal: 18,
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  txBtnText: { fontSize: 14, fontWeight: '800', color: colors.onPrimary },
  tabWrap: {
    backgroundColor: colors.surface,
    borderTopWidth: 1.5,
    borderTopColor: colors.border,
  },
});
