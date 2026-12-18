import type { GameState } from '../../store/types';
import { getRevenueEstimate } from '../economy';
import { createInitialGameState } from '../initialState';
import { createInitialServiceState, startServicePure, stepService } from '../service';

function layout(M: number, S: number, G: number, tour: 1 | 2, speed: number): GameState {
  const s = createInitialGameState(1_700_000_000_000, 7);
  const mastery = {
    ...s.mastery,
    nodes: { ...s.mastery.nodes, kitchen_speed: speed, hall_waiter_speed: speed, hall_turnover_speed: 0 },
  };
  const recipes = s.recipes.map((r, i) => ({ ...r, level: i < 2 ? 10 : 0 })) as unknown as GameState['recipes'];
  return startServicePure({
    ...s,
    tour,
    mastery,
    recipes,
    offerAdReady: false,
    service: createInitialServiceState({ tablesOwned: M, chefsOwned: S, waitersOwned: G, serviceStarted: false }),
  });
}

describe('Q/R estimate vs measured service (10 min fixed layout)', () => {
  test.each([
    [1, 1, 1, 1, 0],
    [2, 1, 1, 1, 0],
    [2, 2, 2, 1, 0],
    [3, 2, 2, 1, 2],
    [4, 2, 2, 1, 3],
    [4, 3, 3, 1, 3],
    [4, 4, 4, 2, 3],
    [3, 3, 1, 2, 1],
  ])('M%i S%i G%i tour %i speed %i deviates <= 5%%', (M, S, G, tour, speed) => {
    let st = layout(M, S, G, tour as 1 | 2, speed);
    for (let i = 0; i < 120; i++) st = stepService(st, 5, st.lastActiveAt, st.lastActiveAt + 5000);
    const q = getRevenueEstimate(st).qPlatesPerSec;
    const measured = st.totalDeliveries / 600;
    expect(Math.abs(measured / q - 1)).toBeLessThanOrEqual(0.05);
  });
});
