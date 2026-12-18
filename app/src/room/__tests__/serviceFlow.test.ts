import {
  assignChefSpots, assignShelfSlots, plateTimelineAt, planChefWalk, planWaiterTrip,
  ringFill, sampleWaiterTrip, stationSpot,
} from '../serviceFlow';

it('keeps distinct positions for four chefs and preserves parallel jobs', () => {
  for (let slotIndex = 0; slotIndex < 6; slotIndex++) {
    const requests = [0, 1, 2, 3].map(chefIndex => ({ chefIndex, slotIndex }));
    const spots = assignChefSpots(requests);
    const places = [...spots.values()];
    expect(new Set(places.map(p => p.spot.x + ',' + p.spot.y)).size).toBe(4);
    const xs = places.slice(0, 3).map(p => p.spot.x).sort((a, b) => a - b);
    expect(Math.min(xs[1] - xs[0], xs[2] - xs[1])).toBeGreaterThanOrEqual(44);
    expect(places[0].spot.dir).toBe(slotIndex % 2 === 0 ? 'NE' : 'NW');
    const next = assignChefSpots([{ ...requests[1], prior: places[1] }, requests[0]]);
    expect(next.get(1)).toEqual(places[1]);
  }
});

it('limits the walk in both directions and fills only after arrival', () => {
  for (const start of [0, 5]) {
    const from = stationSpot(start, 0);
    const to = stationSpot(5 - start, 0);
    const plan = planChefWalk(from, to, 1);
    expect(plan.walkSec).toBe(0.4);
    expect(plan.path[0]).toEqual(from);
    expect(plan.path[plan.path.length - 1]).toEqual(to);
    expect(planChefWalk(to, to, 1).walkSec).toBe(0);
    expect(planChefWalk(from, to, 1, true).walkSec).toBe(0);
    expect([0, 0.4, 1, 2].map(t => ringFill(t, plan.walkSec, 1))).toEqual([0, 0, 1, 1]);
    expect(ringFill(0.7, plan.walkSec, 1)).toBeCloseTo(0.5);
  }
});

it('releases even a plate first seen on the tray and preserves occupied shelf positions', () => {
  const first = { orderId: 'a', recipeSlot: 0, holds: true, sortKey: 1 };
  const second = { ...first, orderId: 'b', sortKey: 2 };
  const slots = assignShelfSlots([first, second]);
  expect(slots.get('a')).not.toBe(slots.get('b'));
  const next = assignShelfSlots([{ ...first, holds: false }, { ...second, given: slots.get('b') },
    { ...first, orderId: 'c', sortKey: 3 }]);
  expect(next.get('c')).toBe(slots.get('a'));
  expect(next.get('b')).toBe(slots.get('b'));
});

it('shows a plate on the shelf before pickup even when delivery starts immediately', () => {
  for (const seat of [0,1,2,3,4,5,6,7] as const) {
    const trip = planWaiterTrip(0, 1, seat, 10, 12);
    const pickup = trip.pickupSec;
    expect(plateTimelineAt(10, 10, pickup).stage).toBe('drop');
    expect(plateTimelineAt(pickup - 0.05, 10, pickup).stage).toBe('shelf');
    expect(sampleWaiterTrip(trip, pickup - 0.05, '8').carrying).toBe(false);
    expect(plateTimelineAt(pickup, 10, pickup).stage).toBe('tray');
    expect(sampleWaiterTrip(trip, pickup, '8').carrying).toBe(true);
    expect(plateTimelineAt(10, 5, pickup).stage).toBe('shelf');
  }
});
