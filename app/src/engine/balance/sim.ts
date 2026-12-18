/**
 * Event-based (fluid) balance simulator for the two-tour world route (73 "Denge ve doğrulama").
 *
 * Purchases/decisions are discrete events; income between events uses the engine's own
 * `getRevenueEstimate` (Q, R). `engine/__tests__/q-deviation.test.ts` verifies against the real
 * `stepService` that the fluid Q matches measured steady-state service (<= 5%).
 * Pure + seed-deterministic. Not imported by the app bundle.
 */
import { OFFLINE_BASE_EFFICIENCY, AD_BOOST_ADD_SEC, AD_BOOST_MAX_SEC } from '../../config/shop';
import { COLLECTION_ITEM_MAP, COLLECTION_SLOTS, COPPER_PITY_GUARANTEE_AT } from '../../config/collection';
import { MASTERY_NODE_ORDER } from '../../config/mastery';
import {
  COPPER_KEY_FIRST_DELIVERY,
  COPPER_KEY_REPEAT_INTERVAL,
  MAX_CHEFS,
  MAX_RECIPE_LEVEL,
  MAX_TABLES,
  MAX_WAITERS,
  OFFER_ARRIVE_SEC,
  OFFER_BOOST_MIN_INTERVAL_SEC,
  OFFER_COOLDOWN_SEC,
  OFFER_FIRST_MIN_DELIVERIES,
  OFFER_FIRST_MIN_PLAY_SEC,
  OFFER_MAX_PER_DAY,
  OFFER_MAX_PER_SESSION,
  OFFER_REWARD_SECONDS_OF_R,
  OFFER_TAPPABLE_SEC,
} from '../../config/world';
import { DEFAULT_REGION_DECISION } from '../../config/content';
import type { CityIndex, CollectionItemId, GameState, MasteryNodeId, SlotIndex } from '../../store/types';
import { equipCollectionItemPure, openCratePure } from '../collection';
import {
  getAveragePlateValue,
  getChefCost,
  getRecipeFormulaValue,
  getRecipeLevelCost,
  getRecipeBulkCost,
  getRecipeUnlockCost,
  getRevenueEstimate,
  getTableCost,
  getWaiterCost,
} from '../economy';
import { createInitialGameState } from '../initialState';
import { applyMasteryUpgrade } from '../mastery';
import { nextRandom } from '../rng';
import { createInitialCityRecipes } from '../travel';

export type StrategyId = 'payback' | 'cheapest' | 'complete_first' | 'random';
export type GroupId = 'continuous' | 'd0' | 'gap8h' | 'gap24h' | 'ads' | 'decliner' | 'd0_ads' | 'skips';
export type OfferPolicy = 'none' | 'watch' | 'decline';

export interface SimOptions {
  strategy: StrategyId;
  group: GroupId;
  /** Hand interaction (tip collection) on/off. */
  interaction: boolean;
  seed: number;
  tours?: 1 | 2;
  /** Visitor offer policy override (defaults: 'watch' for ads/d0_ads, 'decline' for decliner, 'none' otherwise). */
  offerPolicy?: OfferPolicy;
}

export interface CityMetric {
  tour: 1 | 2;
  cityIndex: number;
  activeSec: number;
  wallSec: number;
  maxWaitSec: number;
  purchases: number;
}

export interface SimResult {
  options: SimOptions;
  cities: CityMetric[];
  totalActiveSec: number;
  totalWallSec: number;
  firstPurchaseSec: number | null;
  /** Active seconds when the 1st mastery point is earned (first stand hits Lv 25 in Tour 1). */
  firstMasteryActiveSec: number | null;
  /** Wall seconds when the 1st mastery point is earned. */
  firstMasteryWallSec: number | null;
  /** City 0 snapshot at 300 active seconds. */
  at5min: { tables: number; chefs: number; waiters: number; open: number; complete: number } | null;
  /** Snapshot after day 0 (d0 / d0_ads groups). */
  endOfDay0: { open: number; complete: number; masteryPoints: number } | null;
  purchaseLog: string[];
  deadlock: boolean;
  forcedPayments: number;
  masteryPointsEnd: number;
  /** Total visitors spawned/displayed. */
  visitorShown: number;
  /** Visitors that granted 600 s of x2 income. */
  visitorBoostVisits: number;
  /** Visitors that paid cash. */
  visitorCashVisits: number;
  /** Visitors declined or missed before acceptance. */
  visitorDeclinedVisits: number;
}

type Cand =
  | { kind: 'level'; slot: SlotIndex; cost: number }
  | { kind: 'unlock'; slot: SlotIndex; cost: number }
  | { kind: 'table' | 'chef' | 'waiter'; cost: number };

const TIP_COLLECT_EFFICIENCY = 0.85;
const STARTUP_SEC = 4.5;
const REACTION_SEC = 2;
/** Acceptance delay window inside [OFFER_ARRIVE_SEC, OFFER_TAPPABLE_SEC] = [2, 23]. */
export const OFFER_ACCEPT_DELAY_MIN_SEC = 3;
export const OFFER_ACCEPT_DELAY_MAX_SEC = 6;
/** Wall-clock seconds spent watching a rewarded ad (active game clock pauses). */
export const OFFER_AD_WATCH_WALL_SEC = 15;
/** Delay before the player notices and dismisses an offer in the 'decliner' policy. */
export const OFFER_DECLINE_DELAY_MIN_SEC = 3;
export const OFFER_DECLINE_DELAY_MAX_SEC = 5;
const MASTERY_SPEND_ORDER: MasteryNodeId[] = [
  'trade_sales',
  'kitchen_speed',
  'hall_waiter_speed',
  'kitchen_perfect',
  'trade_offline',
  'hall_turnover_speed',
];

function gauss(rng: { s: number }): number {
  const a = nextRandom(rng.s);
  const b = nextRandom(a.nextState);
  rng.s = b.nextState;
  return Math.sqrt(-2 * Math.log(Math.max(1e-12, a.value))) * Math.cos(2 * Math.PI * b.value);
}

function rand(rng: { s: number }): number {
  const r = nextRandom(rng.s);
  rng.s = r.nextState;
  return r.value;
}

export function runBalanceSim(opts: SimOptions): SimResult {
  const rng = { s: (opts.seed * 2654435761) >>> 0 || 1 };
  const T0 = 1_700_000_000_000;
  const s: GameState = createInitialGameState(T0, opts.seed + 1);
  const route: { tour: 1 | 2; city: CityIndex }[] = [];
  for (let c = 0; c < 6; c++) route.push({ tour: 1, city: c as CityIndex });
  if ((opts.tours ?? 2) === 2) for (let c = 0; c < 6; c++) route.push({ tour: 2, city: c as CityIndex });

  let active = 0;
  let wall = 0;
  let deliveries = 0;
  let nextKeyAt = COPPER_KEY_FIRST_DELIVERY;
  let copperKeys = 0;
  let cashFrac = 0;
  let offerLast = -1e9;
  let offersInSession = 0;
  let offersToday = 0;
  // Wall-clock temporary x2 boost state (matches engine/offline.ts and claimOfferPure).
  let boostUntilWall = -1e9;
  let lastBoostAt = -1e9;
  let visitorShown = 0;
  let boostVisits = 0;
  let cashVisits = 0;
  let visitorDeclinedVisits = 0;
  let dayStartWall = 0;
  type PendingOffer = {
    kind: 'boost' | 'cash';
    rewardCash: number;
    spawnedAtActive: number;
    resolveAtActive: number;
  };
  let pendingOffer: PendingOffer | null = null;
  let diamondsBudget = 0;
  let firstPurchaseSec: number | null = null;
  let firstMasteryActiveSec: number | null = null;
  let firstMasteryWallSec: number | null = null;
  let firstTravelDone = false;
  let deadlock = false;
  let sessionRemaining = Infinity;
  let sessionsToday = 0;
  let endOfDay0: SimResult['endOfDay0'] = null;
  const purchaseLog: string[] = [];
  const cities: CityMetric[] = [];
  let at5min: SimResult['at5min'] = null;

  const g = opts.group;
  const offerPolicy: OfferPolicy =
    opts.offerPolicy ?? (g === 'ads' || g === 'd0_ads' ? 'watch' : g === 'decliner' ? 'decline' : 'none');
  const gapped = g === 'd0' || g === 'd0_ads' || g === 'gap8h' || g === 'gap24h';
  function sessionLen(): number {
    if (g === 'd0' || g === 'd0_ads') return 240 + rand(rng) * 60;
    return 600;
  }
  function gapLen(): number {
    if (g === 'd0' || g === 'd0_ads') {
      sessionsToday += 1;
      if (sessionsToday >= 3) {
        sessionsToday = 0;
        return 20 * 3600;
      }
      return 3600;
    }
    return g === 'gap8h' ? 8 * 3600 : 24 * 3600;
  }
  if (gapped) sessionRemaining = sessionLen();

  const rOf = (): { r: number; q: number } => {
    const e = getRevenueEstimate(s, 0);
    return { r: e.permanentR, q: e.qPlatesPerSec };
  };
  const incomeMult = (): number => {
    let m = 1;
    if (opts.interaction) m *= 1 + 0.05 * TIP_COLLECT_EFFICIENCY;
    if (wall < boostUntilWall - 1e-9) m *= 2;
    return m;
  };

  function openKeys(tag: string): void {
    // copper keys
    while (copperKeys > 0) {
      copperKeys -= 1;
      s.collection.copperKeys = 1;
      const res = openCratePure(s, 'copper', 'key', DEFAULT_REGION_DECISION, T0, `${tag}_${copperKeys}_${deliveries}`);
      s.collection = res.nextState.collection;
      s.rngState = res.nextState.rngState;
      equipBest();
    }
    s.collection = { ...s.collection, copperKeys: 0 };
    while (s.collection.ciniKeys > 0) {
      const res = openCratePure(s, 'cini', 'key', DEFAULT_REGION_DECISION, T0, `${tag}_cini_${s.collection.ciniKeys}_${active}`);
      s.collection = res.nextState.collection;
      s.rngState = res.nextState.rngState;
      equipBest();
    }
  }
  function equipBest(): void {
    for (const slot of COLLECTION_SLOTS) {
      let best: CollectionItemId | null = null;
      let bestVal = -1;
      for (const [id, st] of Object.entries(s.collection.ownedItems)) {
        const cfg = COLLECTION_ITEM_MAP[id as CollectionItemId];
        if (cfg.slot !== slot || !st) continue;
        const v = cfg.baseEffect * (1 + 0.25 * (st.copies - 1));
        if (v > bestVal) {
          bestVal = v;
          best = id as CollectionItemId;
        }
      }
      if (best && s.collection.equipped[slot] !== best) {
        s.collection = equipCollectionItemPure(s.collection, best).collection;
      }
    }
  }
  function spendMastery(): void {
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const id of MASTERY_SPEND_ORDER) {
        const r = applyMasteryUpgrade(s.mastery, id);
        if (r.result.ok) {
          s.mastery = r.mastery;
          progressed = true;
          break;
        }
      }
    }
  }
  void MASTERY_NODE_ORDER;
  void COPPER_PITY_GUARANTEE_AT;
  void OFFER_ARRIVE_SEC;
  void OFFER_TAPPABLE_SEC;

  function rollDay(): void {
    if (wall - dayStartWall >= 86_400) {
      dayStartWall += Math.floor((wall - dayStartWall) / 86_400) * 86_400;
      offersToday = 0;
    }
  }

  function resolvePendingOffer(): void {
    if (pendingOffer === null || active < pendingOffer.resolveAtActive - 1e-9) return;
    const po = pendingOffer;
    pendingOffer = null;
    if (offerPolicy === 'watch') {
      wall += OFFER_AD_WATCH_WALL_SEC;
      rollDay();
      if (po.kind === 'boost') {
        if (wall >= boostUntilWall - 1e-9) {
          boostUntilWall = Math.min(wall + AD_BOOST_MAX_SEC, wall + AD_BOOST_ADD_SEC);
          boostVisits += 1;
        }
      } else {
        cashFrac += po.rewardCash;
        cashVisits += 1;
      }
    } else if (offerPolicy === 'decline') {
      visitorDeclinedVisits += 1;
    }
  }

  function doGap(): void {
    if (pendingOffer !== null) {
      visitorDeclinedVisits += 1;
      pendingOffer = null;
    }
    const gl = gapLen();
    const { r } = rOf();
    const cap = 7200 + (firstTravelDone ? 7200 : 0);
    const off = s.mastery.nodes.trade_offline * 0.1;
    const credited = Math.min(gl, cap);
    const boostOverlap = Math.min(credited, Math.max(0, boostUntilWall - wall));
    const normalSec = credited - boostOverlap;
    cashFrac += Math.floor(r * OFFLINE_BASE_EFFICIENCY * (1 + off) * (2 * boostOverlap + normalSec));
    wall += gl;
    offersInSession = 0;
    rollDay();
    sessionRemaining = sessionLen();
  }

  /** Advances until `cash >= target` or a gap/session boundary occurred. Returns true if target reached. */
  function advanceUntil(target: number, cityActiveStart: { v: number }, waitTrack: { max: number; cur: number }): boolean {
    for (let guard = 0; guard < 100000; guard++) {
      if (cashFrac >= target) return true;
      const { r, q } = rOf();
      const rate = r * incomeMult();
      if (rate <= 0 || q <= 0) {
        deadlock = true;
        return true;
      }
      let dt = (target - cashFrac) / rate;
      if (wall < boostUntilWall - 1e-9 && boostUntilWall - wall < dt) {
        dt = Math.max(boostUntilWall - wall, 1e-6);
      }
      const keyDt = q > 0 ? Math.max(0, nextKeyAt - deliveries) / q : Infinity;
      if (keyDt < dt) dt = Math.max(keyDt, 1e-6);
      let hitBoundary = false;
      if (gapped && sessionRemaining <= dt) {
        dt = sessionRemaining;
        hitBoundary = true;
      }
      // Offer Man visitor state machine (matches service.ts + travel.ts + offline.ts)
      let spawnOfferNow = false;
      let resolveOfferNow = false;
      if (pendingOffer !== null) {
        const tResolve = Math.max(0, pendingOffer.resolveAtActive - active);
        if (tResolve < dt && (!gapped || tResolve < sessionRemaining - 1e-9)) {
          dt = Math.max(tResolve, 1e-6);
          resolveOfferNow = true;
          hitBoundary = false;
        } else if (!hitBoundary && tResolve <= dt + 1e-9 && (!gapped || tResolve < sessionRemaining - 1e-9)) {
          resolveOfferNow = true;
        }
      } else if (offerPolicy !== 'none') {
        rollDay();
        if (offersInSession < OFFER_MAX_PER_SESSION && offersToday < OFFER_MAX_PER_DAY) {
          const tFirst = Math.max(
            OFFER_FIRST_MIN_PLAY_SEC - active,
            (OFFER_FIRST_MIN_DELIVERIES - deliveries) / q,
            0,
          );
          const tSpawn =
            offerLast < -1e8
              ? tFirst
              : Math.max(tFirst, OFFER_COOLDOWN_SEC - (active - offerLast), 0);
          if (tSpawn < dt && (!gapped || tSpawn < sessionRemaining - 1e-9)) {
            dt = Math.max(tSpawn, 1e-6);
            spawnOfferNow = true;
            hitBoundary = false;
          }
        }
      }
      // income with perfect-roll noise
      const p = Math.min(0.25, s.mastery.nodes.kitchen_perfect * 0.02);
      let gain = rate * dt;
      const plates = q * dt;
      if (p > 0 && plates > 1) {
        const rel = (2 * Math.sqrt(p * (1 - p))) / (1 + 2 * p) / Math.sqrt(plates);
        gain *= 1 + rel * gauss(rng);
      }
      cashFrac += gain;
      deliveries += plates;
      active += dt;
      wall += dt;
      waitTrack.cur += dt;
      if (waitTrack.cur > waitTrack.max) waitTrack.max = waitTrack.cur;
      if (gapped) sessionRemaining -= dt;
      cityActiveStart.v += 0;
      if (deliveries >= nextKeyAt - 1e-9) {
        while (deliveries >= nextKeyAt - 1e-9) {
          copperKeys += 1;
          nextKeyAt += COPPER_KEY_REPEAT_INTERVAL;
        }
        openKeys(`k${Math.floor(active)}`);
      }
      if (resolveOfferNow || (pendingOffer !== null && active >= pendingOffer.resolveAtActive - 1e-9)) {
        resolvePendingOffer();
      }
      if (spawnOfferNow && pendingOffer === null) {
        const boostActiveNow = wall < boostUntilWall - 1e-9;
        const asBoost = !boostActiveNow && active - lastBoostAt >= OFFER_BOOST_MIN_INTERVAL_SEC - 1e-6;
        const rewardCash = asBoost ? 0 : Math.floor(OFFER_REWARD_SECONDS_OF_R * rOf().r);
        if (asBoost || rewardCash > 0) {
          offerLast = active;
          if (asBoost) lastBoostAt = active;
          offersInSession += 1;
          offersToday += 1;
          visitorShown += 1;
          const delay =
            offerPolicy === 'watch'
              ? OFFER_ACCEPT_DELAY_MIN_SEC + rand(rng) * (OFFER_ACCEPT_DELAY_MAX_SEC - OFFER_ACCEPT_DELAY_MIN_SEC)
              : OFFER_DECLINE_DELAY_MIN_SEC + rand(rng) * (OFFER_DECLINE_DELAY_MAX_SEC - OFFER_DECLINE_DELAY_MIN_SEC);
          pendingOffer = {
            kind: asBoost ? 'boost' : 'cash',
            rewardCash,
            spawnedAtActive: active,
            resolveAtActive: active + delay,
          };
        }
      }
      if (hitBoundary) {
        if ((g === 'd0' || g === 'd0_ads') && endOfDay0 === null && sessionsToday === 2) {
          endOfDay0 = {
            open: s.recipes.filter((x) => x.level > 0).length,
            complete: s.recipes.filter((x) => x.level >= MAX_RECIPE_LEVEL).length,
            masteryPoints: s.mastery.totalPointsEarned,
          };
        }
        doGap();
        return false;
      }
    }
    deadlock = true;
    return true;
  }

  function candidates(): Cand[] {
    const out: Cand[] = [];
    for (let i = 0; i < 6; i++) {
      const slot = i as SlotIndex;
      const lvl = s.recipes[i].level;
      if (lvl === 0) {
        if (i > 0 && s.recipes[i - 1].level >= 10) out.push({ kind: 'unlock', slot, cost: getRecipeUnlockCost(slot, s.cityIndex, s.tour) });
      } else if (lvl < MAX_RECIPE_LEVEL) {
        out.push({ kind: 'level', slot, cost: getRecipeLevelCost(slot, lvl, s.cityIndex, s.tour) });
      }
    }
    if (s.service.tablesOwned < MAX_TABLES) out.push({ kind: 'table', cost: getTableCost(s.service.tablesOwned, s.cityIndex, s.tour) });
    if (s.service.chefsOwned < MAX_CHEFS) out.push({ kind: 'chef', cost: getChefCost(s.service.chefsOwned, s.cityIndex, s.tour) });
    if (s.service.waitersOwned < MAX_WAITERS) out.push({ kind: 'waiter', cost: getWaiterCost(s.service.waitersOwned, s.cityIndex, s.tour) });
    return out;
  }

  function apply(c: Cand, sign: 1 | -1): void {
    switch (c.kind) {
      case 'level':
        s.recipes[c.slot].level += sign;
        break;
      case 'unlock':
        if (sign === 1) {
          s.recipes[c.slot].valueFloor = getAveragePlateValue(s.recipes);
          s.recipes[c.slot].level = 1;
        } else {
          s.recipes[c.slot].level = 0;
          s.recipes[c.slot].valueFloor = 0;
        }
        break;
      case 'table':
        s.service.tablesOwned += sign;
        break;
      case 'chef':
        s.service.chefsOwned += sign;
        break;
      case 'waiter':
        s.service.waitersOwned += sign;
        break;
    }
  }

  function paybackOf(c: Cand, baseR: number, all: Cand[]): number {
    const gainOf = (): number => rOf().r - baseR;
    apply(c, 1);
    let gain = gainOf();
    let cost = c.cost;
    apply(c, -1);
    let best = gain > 1e-12 ? cost / gain : Infinity;
    if (c.kind === 'level' || c.kind === 'unlock') {
      // lookahead to next threshold (10 / 25)
      const slot = c.slot;
      const start = c.kind === 'unlock' ? 0 : s.recipes[slot].level;
      const target = start < 10 ? 10 : MAX_RECIPE_LEVEL;
      const steps = target - start;
      if (steps > 1 || c.kind === 'unlock') {
        const savedLevel = s.recipes[slot].level;
        const savedFloor = s.recipes[slot].valueFloor;
        let tc = 0;
        if (c.kind === 'unlock') {
          tc += c.cost;
          s.recipes[slot].valueFloor = getAveragePlateValue(s.recipes);
          s.recipes[slot].level = 1;
          tc += getRecipeBulkCost(slot, 1, target - 1, s.cityIndex, s.tour);
        } else {
          tc = getRecipeBulkCost(slot, start, steps, s.cityIndex, s.tour);
        }
        s.recipes[slot].level = target;
        gain = rOf().r - baseR;
        s.recipes[slot].level = savedLevel;
        s.recipes[slot].valueFloor = savedFloor;
        cost = tc;
        if (gain > 1e-12) best = Math.min(best, cost / gain);
      }
    } else if (best === Infinity) {
      // expansion with zero immediate gain: bundle with another expansion
      for (const o of all) {
        if (o === c || (o.kind !== 'table' && o.kind !== 'chef' && o.kind !== 'waiter')) continue;
        apply(c, 1);
        apply(o, 1);
        gain = rOf().r - baseR;
        apply(o, -1);
        apply(c, -1);
        if (gain > 1e-12) best = Math.min(best, (c.cost + o.cost) / gain);
      }
    }
    return best;
  }

  function choose(cands: Cand[]): Cand | null {
    if (cands.length === 0) return null;
    const cash = cashFrac;
    switch (opts.strategy) {
      case 'cheapest':
        return cands.reduce((a, b) => (b.cost < a.cost ? b : a));
      case 'random': {
        // Uniformly random candidate (waits for it); affordable ones are preferred only by chance.
        void cash;
        return cands[Math.floor(rand(rng) * cands.length)];
      }
      case 'complete_first': {
        let lead: Cand | null = null;
        let leadLvl = -1;
        for (const c of cands) {
          if (c.kind !== 'level') continue;
          const lv = s.recipes[c.slot].level;
          if (lv > leadLvl) {
            leadLvl = lv;
            lead = c;
          }
        }
        const unlockable = cands.find((c) => c.kind === 'unlock');
        const base = lead ?? unlockable ?? cands[0];
        const cheapExp = cands
          .filter((c) => c.kind === 'table' || c.kind === 'chef' || c.kind === 'waiter')
          .filter((c) => c.cost <= 0.3 * base.cost && c.cost <= cash)
          .sort((a, b) => a.cost - b.cost)[0];
        // Finish the leading slot first; only start the next one after it is complete.
        if (cheapExp) return cheapExp;
        if (lead) return lead;
        return unlockable ?? cands[0];
      }
      default: {
        const baseR = rOf().r;
        let best: Cand | null = null;
        let bestPb = Infinity;
        for (const c of cands) {
          const pb = paybackOf(c, baseR, cands);
          if (pb < bestPb - 1e-12 || (Math.abs(pb - bestPb) <= 1e-12 && best !== null && c.cost < best.cost)) {
            best = c;
            bestPb = pb;
          }
        }
        return best ?? cands.reduce((a, b) => (b.cost < a.cost ? b : a));
      }
    }
  }

  function spendDiamondsForSkip(waitEstimateSec: number): void {
    if (g !== 'skips') return;
    const unlocked = s.service.tablesOwned >= 2 || firstTravelDone;
    if (!unlocked) return;
    const { r } = rOf();
    const tryWarp = (sec: number, price: number, minWait: number): boolean => {
      if (diamondsBudget >= price && waitEstimateSec >= minWait) {
        diamondsBudget -= price;
        cashFrac += Math.floor(r * sec);
        return true;
      }
      return false;
    };
    while (tryWarp(14400, 100, 1800) || tryWarp(3600, 30, 400) || tryWarp(600, 6, 60)) {
      waitEstimateSec = Math.max(0, waitEstimateSec - 1);
    }
  }

  for (const stop of route) {
    // City travel clears activeOffer (travel.ts) while preserving offerPacing and boostUntilWall.
    pendingOffer = null;
    s.tour = stop.tour;
    s.cityIndex = stop.city;
    s.recipes = createInitialCityRecipes() as unknown as GameState['recipes'];
    s.service = { ...s.service, tablesOwned: 1, chefsOwned: 1, waitersOwned: 1 };
    cashFrac = 0;
    diamondsBudget = g === 'skips' ? 300 : 0;
    const cityStartActive = active;
    const cityStartWall = wall;
    const waitTrack = { max: 0, cur: 0 };
    let purchases = 0;
    // Startup: first delivery at 4.5 s
    active += STARTUP_SEC;
    wall += STARTUP_SEC;
    if (gapped) sessionRemaining -= STARTUP_SEC;
    const trackStart = { v: cityStartActive };
    while (s.recipes.some((r) => r.level < MAX_RECIPE_LEVEL)) {
      const cands = candidates();
      const pick = choose(cands);
      if (!pick) {
        deadlock = true;
        break;
      }
      if (pick.cost > cashFrac) {
        const { r } = rOf();
        spendDiamondsForSkip((pick.cost - cashFrac) / Math.max(1e-9, r * incomeMult()));
      }
      waitTrack.cur = 0;
      let reached = false;
      while (!reached) {
        reached = advanceUntil(pick.cost, trackStart, waitTrack);
        if (deadlock) break;
        if (!reached) {
          // After a gap the player may choose again; keep the pick for simplicity of the target.
          if (cashFrac >= pick.cost) reached = true;
        }
      }
      if (deadlock) break;
      // purchase
      cashFrac -= pick.cost;
      active += REACTION_SEC;
      wall += REACTION_SEC;
      if (gapped) sessionRemaining -= REACTION_SEC;
      if (!gapped || sessionRemaining > 1e-9) {
        resolvePendingOffer();
      }
      const slotBefore = pick.kind === 'level' || pick.kind === 'unlock' ? s.recipes[pick.slot].level : 0;
      apply(pick, 1);
      purchases += 1;
      if (firstPurchaseSec === null) firstPurchaseSec = active;
      if (purchaseLog.length < 60 && cities.length === 0) {
        purchaseLog.push(`${Math.round(active - cityStartActive)}s ${pick.kind}${'slot' in pick ? ':' + pick.slot : ''}${pick.kind === 'level' ? '→L' + (slotBefore + 1) : ''} (${pick.cost})`);
      }
      if (pick.kind === 'level' && slotBefore + 1 === MAX_RECIPE_LEVEL && stop.tour === 1) {
        const key = `c${stop.city}_s${pick.slot}`;
        if (!s.mastery.awardedRecipeKeys[key] && s.mastery.totalPointsEarned < 36) {
          const prevEarned = s.mastery.totalPointsEarned;
          s.mastery = {
            ...s.mastery,
            availablePoints: s.mastery.availablePoints + 1,
            totalPointsEarned: s.mastery.totalPointsEarned + 1,
            awardedRecipeKeys: { ...s.mastery.awardedRecipeKeys, [key]: true },
          };
          if (prevEarned === 0 && s.mastery.totalPointsEarned >= 1 && firstMasteryActiveSec === null) {
            firstMasteryActiveSec = active;
            firstMasteryWallSec = wall;
          }
          spendMastery();
        }
      }
      if (cities.length === 0 && at5min === null && active - cityStartActive >= 300) {
        at5min = {
          tables: s.service.tablesOwned,
          chefs: s.service.chefsOwned,
          waiters: s.service.waitersOwned,
          open: s.recipes.filter((x) => x.level > 0).length,
          complete: s.recipes.filter((x) => x.level >= MAX_RECIPE_LEVEL).length,
        };
      }
    }
    if (deadlock) break;
    // 6/6: çini key (once per tour+city)
    s.collection = { ...s.collection, ciniKeys: s.collection.ciniKeys + 1 };
    openKeys(`cini_${stop.tour}_${stop.city}`);
    cities.push({
      tour: stop.tour,
      cityIndex: stop.city,
      activeSec: active - cityStartActive,
      wallSec: wall - cityStartWall,
      maxWaitSec: waitTrack.max,
      purchases,
    });
    firstTravelDone = true;
  }
  void getRecipeFormulaValue;

  return {
    options: opts,
    cities,
    totalActiveSec: active,
    totalWallSec: wall,
    firstPurchaseSec,
    firstMasteryActiveSec,
    firstMasteryWallSec,
    at5min,
    endOfDay0,
    purchaseLog,
    deadlock,
    forcedPayments: 0,
    masteryPointsEnd: s.mastery.totalPointsEarned,
    visitorShown,
    visitorBoostVisits: boostVisits,
    visitorCashVisits: cashVisits,
    visitorDeclinedVisits,
  };
}
