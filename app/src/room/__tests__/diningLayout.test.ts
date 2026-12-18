import { RESTAURANT_ROUTES } from '../../config/restaurants';
import { diningLayout } from '../diningLayout';
import { restaurantTrim } from '../restaurantTrim';
import { MOCK_MANIFEST_V1_8DIR } from '../atlasContract';
import { evaluateRoomScene } from '../roomEngine';
import { buildCustomerWalkInPath, buildCustomerWalkOutPath, buildWaiterReturnPath } from '../roomLayout';
import { planWaiterTrip } from '../serviceFlow';
import { computeRoomTouchTargets, createTouchViewport } from '../touchGeometry';
import { createBusyHallScenario } from '../v3Contract';

const routes = RESTAURANT_ROUTES.flatMap((route, city) => route.map(size => ({ city, size })));
test.each(routes)('city $city, $size stands: seats, routes and touches share table geometry', ({city, size}) => {
  const hall = diningLayout(city, size);
  const base = createBusyHallScenario(10);
  const snapshot = { ...base, cityIndex: city, recipes: base.recipes.slice(0, size) };
  const scene = evaluateRoomScene(snapshot, 10, MOCK_MANIFEST_V1_8DIR);
  const targets = computeRoomTouchTargets(createTouchViewport(375, 700), snapshot, scene);
  expect(hall.tables).toHaveLength(4);
  expect(hall.seats).toHaveLength(8);
  for (const [i, table] of hall.tables.entries()) {
    expect(table.tableIndex).toBe(i);
    const drawn = scene.drawList.find(d => d.kind === 'table' && d.tableIndex === i);
    expect(drawn).toMatchObject({ x: table.x, y: table.y });
    expect(hall.byTable[i]).toHaveLength(2);
    for (const seat of hall.byTable[i]) {
      const id = seat.seatId;
      expect(hall.seats[id]).toEqual(seat);
      expect(Math.floor(id / 2)).toBe(i);
      expect(Math.abs(seat.platePt.x - table.x)).toBeLessThan(table.width / 2);
      expect(Math.abs(seat.platePt.y - table.y)).toBeLessThan(table.height / 2);
      const incoming = buildCustomerWalkInPath(id, hall.seats);
      expect(incoming[incoming.length - 1]).toEqual(seat.guestPt);
      expect(buildCustomerWalkOutPath(id, hall.seats)).toEqual([...incoming].reverse());
      const trip = planWaiterTrip(0, 1, id, 0, 2, hall.seats);
      expect(trip.carry[trip.carry.length - 1]).toEqual(seat.waiterDeliverPt);
      expect(buildWaiterReturnPath(id, 0, hall.seats)[0]).toEqual(seat.waiterDeliverPt);
      const target = targets.find(t => t.id === `seat_${id}`);
      if (target) {
        expect(target.rect.left + target.rect.width / 2).toBeCloseTo(seat.touchCenter.x);
        expect(target.rect.top + target.rect.height / 2).toBeCloseTo(seat.touchCenter.y);
      }
    }
  }
  const trim = restaurantTrim(city, size);
  expect(trim.length).toBeGreaterThan(0);
  for (const layer of trim) {
    expect(layer.d).not.toMatch(/NaN|Infinity|undefined/);
    expect(layer.opacity).toBeGreaterThan(0);
    expect(layer.opacity).toBeLessThanOrEqual(1);
  }
});
