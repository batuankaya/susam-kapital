import { createInitialGameState } from '../../engine/initialState';
import { getQuestGuidance } from '../../engine/quests';
import {
  computeCourtyardGate,
  resolveQuestRoute,
  windowManager,
  type WindowId,
} from '../presentation';

function route(state: ReturnType<typeof createInitialGameState>) {
  const g = getQuestGuidance(state);
  return resolveQuestRoute({
    destination: g.destination,
    tablesOwned: state.service.tablesOwned,
    maxTables: 4,
    travelClosed: g.travelClosed,
  });
}

describe('window sequence at app root', () => {
  beforeEach(() => windowManager.reset());

  it('ad result first, then pending claim, then starter pack; one window at a time', () => {
    const seen: (WindowId | null)[] = [];
    windowManager.subscribe(() => seen.push(windowManager.getActive()));
    windowManager.want('starter');
    windowManager.want('offline');
    windowManager.want('ad'); // reklam açıkken yeni alacak geldi
    expect(windowManager.getActive()).toBe('ad');
    windowManager.release('ad'); // sonuç veya iptal ve gerçek kapanma
    expect(windowManager.getActive()).toBe('offline');
    windowManager.release('offline'); // tahsil
    expect(windowManager.getActive()).toBe('starter');
    windowManager.release('starter');
    expect(windowManager.getActive()).toBeNull();
    expect(seen).toEqual(['starter', 'offline', 'ad', 'offline', 'starter', null]);
  });

  it('vault, visitor, settings, guide, quest and income never open a second local window', () => {
    expect(windowManager.want('crate')).toBe(true);
    for (const w of ['offer', 'settings', 'guide', 'quest', 'income', 'visitor'] as const) {
      expect(windowManager.want(w)).toBe(false);
    }
    windowManager.release('crate');
    expect(windowManager.getActive()).toBeNull();
    expect(windowManager.want('quest')).toBe(true);
  });

  it('closing leaves no blocker: gate recovers after the last release', () => {
    windowManager.want('settings');
    const covered = computeCourtyardGate({
      ready: true, appActive: true, courtyardTabActive: true,
      windowActive: windowManager.getActive(), layoutReady: true,
    });
    expect(covered.drawable).toBe(false);
    windowManager.release('settings');
    const open = computeCourtyardGate({
      ready: true, appActive: true, courtyardTabActive: true,
      windowActive: windowManager.getActive(), layoutReady: true,
    });
    expect(open.drawable).toBe(true);
    expect(open.reachable).toBe(true);
  });

  it('background and tab change at 89 s are not drawable, return is', () => {
    const args = { ready: true, courtyardTabActive: true, windowActive: null, layoutReady: true } as const;
    expect(computeCourtyardGate({ ...args, appActive: false }).offerEligible).toBe(false);
    expect(computeCourtyardGate({ ...args, appActive: true, courtyardTabActive: false }).offerEligible).toBe(false);
    expect(computeCourtyardGate({ ...args, appActive: true }).offerEligible).toBe(true);
  });
});

describe('quest guidance reaches the real destination', () => {
  it('first quest points to the courtyard', () => {
    const r = route(createInitialGameState());
    expect(r?.tab).toBe('courtyard');
  });

  it('never routes to a closed travel destination', () => {
    const s = createInitialGameState();
    const g = getQuestGuidance(s);
    const r = resolveQuestRoute({
      destination: { tab: 'world', section: 'travel', rowIndex: null },
      tablesOwned: s.service.tablesOwned,
      maxTables: 4,
      travelClosed: true,
    });
    expect(g.travelClosed).toBe(false);
    expect(r?.tab).not.toBe('world');
  });
});
