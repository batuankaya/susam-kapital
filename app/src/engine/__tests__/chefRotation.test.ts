import { createInitialGameState } from '../initialState';
import { selectRoomView } from '../selectors';
import { addChefToService, addTableToService, bootstrapServiceAssignments, startServicePure, stepService } from '../service';

const NOW = 1_700_000_000_000;

function unlockSecondMachine(state: ReturnType<typeof createInitialGameState>): ReturnType<typeof createInitialGameState> {
  const [first, ...tail] = state.recipes;
  return { ...state, recipes: [{ ...first, level: 10, machines: 2 }, ...tail] as const };
}

function roundTripSave(state: ReturnType<typeof createInitialGameState>) {
  const restored: ReturnType<typeof createInitialGameState> = JSON.parse(JSON.stringify(state));
  return bootstrapServiceAssignments(restored);
}

function advanceOneCookWave(
  state: ReturnType<typeof createInitialGameState>,
  stageEndsAtSec: number,
) {
  const dt = stageEndsAtSec - state.service.activeTimeSec;
  const startMs = NOW + state.service.activeTimeSec * 1000;
  return stepService(state, dt, startMs, startMs + dt * 1000);
}

test('a single machine serves one order at a time and rotates work among all four chefs', () => {
  let state = startServicePure(createInitialGameState(NOW));
  for (let i = 0; i < 3; i++) state = addChefToService(addTableToService(state));
  const jobs = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const active = selectRoomView(state).chefs.filter(c => c.status === 'cooking');
    expect(active).toHaveLength(1);
    const chef = active[0];
    expect(chef.index).toBe(i % 4);
    expect(chef.slotIndex).toBe(0);
    expect(chef.orderId).toBeTruthy();
    jobs.add(chef.orderId!);
    expect(bootstrapServiceAssignments(state).service.chefs).toEqual(state.service.chefs);
    state = advanceOneCookWave(state, chef.stageEndsAtSec!);
  }
  expect(jobs.size).toBe(8);
});

test('two chefs cook concurrently on two machines across multiple waves', () => {
  let state = unlockSecondMachine(createInitialGameState(NOW));
  for (let i = 0; i < 3; i++) state = addTableToService(state);
  state = addChefToService(state);
  state = startServicePure(state);

  const jobs = new Set<string>();
  for (let wave = 0; wave < 4; wave++) {
    const active = selectRoomView(state).chefs.filter(c => c.status === 'cooking');
    expect(active).toHaveLength(2);
    expect(active.map(c => c.index).sort((a, b) => a - b)).toEqual([0, 1]);
    expect(active.map(c => c.slotIndex)).toEqual([0, 0]);
    expect(active[0].orderId).toBeTruthy();
    expect(active[1].orderId).toBeTruthy();
    expect(active[0].orderId).not.toBe(active[1].orderId);
    expect(active[0].stageEndsAtSec).toBe(active[1].stageEndsAtSec);
    jobs.add(active[0].orderId!);
    jobs.add(active[1].orderId!);
    expect(bootstrapServiceAssignments(state).service.chefs).toEqual(state.service.chefs);
    state = advanceOneCookWave(state, active[0].stageEndsAtSec!);
  }
  expect(jobs.size).toBe(8);
});

test('hiring a second chef mid-service immediately starts cooking on the second free machine', () => {
  let state = startServicePure(unlockSecondMachine(createInitialGameState(NOW)));
  const before = selectRoomView(state).chefs.filter(c => c.status === 'cooking');
  expect(before).toHaveLength(1);
  expect(before[0].index).toBe(0);
  expect(before[0].slotIndex).toBe(0);

  state = addChefToService(state);
  const after = selectRoomView(state).chefs.filter(c => c.status === 'cooking');
  expect(after).toHaveLength(2);
  expect(after.map(c => c.index)).toEqual([0, 1]);
  expect(after.map(c => c.slotIndex)).toEqual([0, 0]);
  expect(after[0].orderId).not.toBe(after[1].orderId);
  expect(bootstrapServiceAssignments(state).service.chefs).toEqual(state.service.chefs);
});

test('three chefs rotate fairly across two concurrent machines', () => {
  let state = unlockSecondMachine(createInitialGameState(NOW));
  for (let i = 0; i < 3; i++) state = addTableToService(state);
  for (let i = 0; i < 2; i++) state = addChefToService(state);
  state = startServicePure(state);

  const expectedByWave: [number, number][] = [
    [0, 1],
    [2, 0],
    [1, 2],
    [0, 1],
  ];
  const jobs = new Set<string>();
  const counts = [0, 0, 0];

  for (const [slot0Chef, slot1Chef] of expectedByWave) {
    const chefs = selectRoomView(state).chefs;
    const active = chefs.filter(c => c.status === 'cooking');
    const idle = chefs.filter(c => c.status === 'idle');
    expect(active).toHaveLength(2);
    expect(idle).toHaveLength(1);
    expect(active.map(c => c.index)).toEqual([slot0Chef, slot1Chef].sort((a,b) => a-b));
    for (const c of active) {
      counts[c.index] += 1;
      jobs.add(c.orderId!);
    }
    expect(bootstrapServiceAssignments(state).service.chefs).toEqual(state.service.chefs);
    state = advanceOneCookWave(state, active[0].stageEndsAtSec!);
  }

  expect(jobs.size).toBe(8);
  expect(counts).toEqual([3, 3, 2]);
});

test('four chefs rotate in pairs across two concurrent machines', () => {
  let state = unlockSecondMachine(createInitialGameState(NOW));
  for (let i = 0; i < 3; i++) state = addTableToService(state);
  for (let i = 0; i < 3; i++) state = addChefToService(state);
  state = startServicePure(state);

  const expectedByWave: [number, number][] = [
    [0, 1],
    [2, 3],
    [0, 1],
    [2, 3],
  ];
  const jobs = new Set<string>();

  for (const [slot0Chef, slot1Chef] of expectedByWave) {
    const chefs = selectRoomView(state).chefs;
    const active = chefs.filter(c => c.status === 'cooking');
    const idle = chefs.filter(c => c.status === 'idle');
    expect(active).toHaveLength(2);
    expect(idle).toHaveLength(2);
    expect(active.map(c => c.index)).toEqual([slot0Chef, slot1Chef].sort((a,b) => a-b));
    for (const c of active) jobs.add(c.orderId!);
    expect(bootstrapServiceAssignments(state).service.chefs).toEqual(state.service.chefs);
    state = advanceOneCookWave(state, active[0].stageEndsAtSec!);
  }

  expect(jobs.size).toBe(8);
});

test('chef rotation continues cleanly after save and reload with single and multiple machines', () => {
  // Single machine with 4 chefs: save & reload mid-rotation
  let single = startServicePure(createInitialGameState(NOW));
  for (let i = 0; i < 3; i++) single = addChefToService(addTableToService(single));

  for (let i = 0; i < 8; i++) {
    if (i === 2 || i === 5) {
      const beforeReload = single.service.chefs;
      single = roundTripSave(single);
      expect(single.service.chefs).toEqual(beforeReload);
    }
    const active = selectRoomView(single).chefs.filter(c => c.status === 'cooking');
    expect(active).toHaveLength(1);
    expect(active[0].index).toBe(i % 4);
    single = advanceOneCookWave(single, active[0].stageEndsAtSec!);
  }

  // Two machines with 3 chefs: save & reload between every wave
  let multi = unlockSecondMachine(createInitialGameState(NOW));
  for (let i = 0; i < 3; i++) multi = addTableToService(multi);
  for (let i = 0; i < 2; i++) multi = addChefToService(multi);
  multi = startServicePure(multi);

  const expectedByWave: [number, number][] = [
    [0, 1],
    [2, 0],
    [1, 2],
    [0, 1],
  ];

  for (const [slot0Chef, slot1Chef] of expectedByWave) {
    const beforeReload = multi.service.chefs;
    multi = roundTripSave(multi);
    expect(multi.service.chefs).toEqual(beforeReload);
    const active = selectRoomView(multi).chefs.filter(c => c.status === 'cooking');
    expect(active).toHaveLength(2);
    expect(active.map(c => c.index)).toEqual([slot0Chef, slot1Chef].sort((a,b) => a-b));
    multi = advanceOneCookWave(multi, active[0].stageEndsAtSec!);
  }
});
