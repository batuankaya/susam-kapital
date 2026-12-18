import { RESTAURANT_ROUTES } from '../../config/restaurants';
import { venueFor, venuePaths } from '../venue';

describe('restaurant interiors', () => {
  it.each(RESTAURANT_ROUTES.map((route,city) => ({ city, route })))(
    'gives each stop in city $city distinct scenery and furniture', ({ city, route }) => {
      const rooms = route.map(size => venuePaths(city, size));
      expect(new Set(rooms.map(parts => JSON.stringify(parts))).size).toBe(route.length);
      expect(new Set(route.map(size => venueFor(size).wood)).size).toBe(route.length);
      for (const parts of rooms) {
        expect(parts.length).toBeGreaterThan(0);
        for (const part of parts) {
          expect(part.d).not.toMatch(/NaN|Infinity|undefined/);
          expect(part.color).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
        }
      }
    },
  );
});
