/**
 * Canonical Tur 3 example snapshots (Başlangıç, Yoğun Salon, 6/6) for Neon-2, Neon-3,
 * Neon-4, visual previews, and snapshot tests (75 + 79).
 */

import { DEFAULT_CONTENT_CONFIG } from '../config/content';
import type { GameState, RoomView } from '../store/types';
import { createInitialGameState } from './initialState';
import { selectRoomView } from './selectors';
import {
  addChefToService,
  addTableToService,
  addWaiterToService,
  startServicePure,
  stepService,
} from './service';

const EXAMPLE_EPOCH_MS = 1_765_800_000_000;

/** 1. Başlangıç durumu: Kadıköy, 0 sn, 1 masa (2 müşteri bekliyor), 1 şef, 1 garson, "Servisi başlat" CTA aktif. */
export function createInitialExampleState(): GameState {
  return createInitialGameState(EXAMPLE_EPOCH_MS, 101);
}

/** 2. Yoğun salon: Kadıköy, 4 masa, 3 şef, 3 garson, 4 açık tarif, öncelik uygun, bahşiş + teklifçi + pet aktif. */
export function createBusyHallExampleState(): GameState {
  let state = createInitialGameState(EXAMPLE_EPOCH_MS, 202);
  state = {
    ...state,
    restaurantSize: 4,
    cash: 12_450,
    runLifetimeCash: 84_200,
    lifetimeCash: 84_200,
    diamonds: 65,
    totalPlayTimeSec: 120,
    recipes: [
      { slotIndex: 0, level: 16, valueFloor: 0 },
      { slotIndex: 1, level: 12, valueFloor: 15 },
      { slotIndex: 2, level: 10, valueFloor: 48 },
      { slotIndex: 3, level: 4, valueFloor: 180 },
      { slotIndex: 4, level: 0, valueFloor: 0 },
      { slotIndex: 5, level: 0, valueFloor: 0 },
    ],
    collection: {
      ...state.collection,
      copperKeys: 1,
      ownedItems: {
        hat_susam: { copies: 2 },
        apron_lale: { copies: 1 },
        pet_tekir: { copies: 1 },
      },
      equipped: {
        hat: 'hat_susam',
        apron: 'apron_lale',
        shoes: null,
        pet: 'pet_tekir',
      },
    },
    timeWarpUnlocked: true,
    offerAdReady: true,
  };

  state = startServicePure(state);
  state = addTableToService(state);
  state = addTableToService(state);
  state = addTableToService(state);
  state = addChefToService(state);
  state = addChefToService(state);
  state = addWaiterToService(state);
  state = addWaiterToService(state);

  // Advance ~25s so orders fill cooking/shelf/carrying, tips drop, and Offer Man spawns.
  for (let i = 0; i < 10; i++) {
    state = stepService(
      state,
      2.5,
      EXAMPLE_EPOCH_MS + i * 2_500,
      EXAMPLE_EPOCH_MS + (i + 1) * 2_500,
    );
  }
  return state;
}

/** 3. 6/6 Tamamlandı: Kadıköy tüm 6 tarif Seviye 25, Çini Anahtar verildi, ilk dalgada ABD "Yakında". */
export function createSixOfSixExampleState(): GameState {
  let state = createInitialGameState(EXAMPLE_EPOCH_MS, 303);
  state = {
    ...state,
    restaurantSize: 6,
    cash: 250_000,
    runLifetimeCash: 12_500_000,
    lifetimeCash: 12_500_000,
    diamonds: 140,
    totalDeliveries: 640,
    cityDeliveries: 640,
    totalPlayTimeSec: 3_600,
    timeWarpUnlocked: true,
    recipes: [
      { slotIndex: 0, level: 25, valueFloor: 0 },
      { slotIndex: 1, level: 25, valueFloor: 20 },
      { slotIndex: 2, level: 25, valueFloor: 80 },
      { slotIndex: 3, level: 25, valueFloor: 320 },
      { slotIndex: 4, level: 25, valueFloor: 1_280 },
      { slotIndex: 5, level: 25, valueFloor: 5_120 },
    ],
    mastery: {
      availablePoints: 6,
      totalPointsEarned: 6,
      nodes: {
        kitchen_speed: 0,
        kitchen_perfect: 0,
        hall_waiter_speed: 0,
        hall_turnover_speed: 0,
        trade_sales: 0,
        trade_offline: 0,
      },
      awardedRecipeKeys: {
        c0_s0: true,
        c0_s1: true,
        c0_s2: true,
        c0_s3: true,
        c0_s4: true,
        c0_s5: true,
      },
      resetUsedKeys: {},
    },
    collection: {
      ...state.collection,
      copperKeys: 2,
      ciniKeys: 1,
      nextCopperKeyAtDelivery: 720,
      ciniKeyAwardedKeys: { t1_c0: true },
    },
  };

  state = startServicePure(state);
  state = addTableToService(state);
  state = addTableToService(state);
  state = addTableToService(state);
  state = addChefToService(state);
  state = addChefToService(state);
  state = addChefToService(state);
  state = addWaiterToService(state);
  state = addWaiterToService(state);
  state = addWaiterToService(state);
  state = stepService(state, 5, EXAMPLE_EPOCH_MS, EXAMPLE_EPOCH_MS + 5_000);
  return state;
}

/** Pre-built RoomView fixtures for quick Neon-2 / Neon-3 prototyping & testing. */
export function getExampleRoomViews(): {
  initial: RoomView;
  busyHall: RoomView;
  sixOfSix: RoomView;
} {
  return {
    initial: selectRoomView(
      createInitialExampleState(),
      EXAMPLE_EPOCH_MS,
      DEFAULT_CONTENT_CONFIG,
    ),
    busyHall: selectRoomView(
      createBusyHallExampleState(),
      EXAMPLE_EPOCH_MS + 25_000,
      DEFAULT_CONTENT_CONFIG,
    ),
    sixOfSix: selectRoomView(
      createSixOfSixExampleState(),
      EXAMPLE_EPOCH_MS + 5_000,
      DEFAULT_CONTENT_CONFIG,
    ),
  };
}
