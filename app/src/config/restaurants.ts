// Each stop ends in the full six-recipe restaurant. Older saves started there.
export const RESTAURANT_ROUTES: readonly (readonly number[])[] = [
  [2, 3, 4, 5, 6],
  [2, 4, 6],
  [2, 3, 5, 6],
  [2, 4, 5, 6],
  [2, 3, 4, 6],
  [2, 3, 5, 6],
];

// Active seconds for the walk to the cart and back. No waiter upgrade applies.
export const SELF_PICKUP_SEC = 1.5;

export const RESTAURANT_NAMES = ['', '', 'Sokak tezgâhı', 'Büfe', 'Kafe', 'Lokanta', 'Büyük restoran'];

export function restaurantStage(city: number, size = 6) {
  const route = RESTAURANT_ROUTES[city];
  const index = route.includes(size) ? route.indexOf(size) : route.length - 1;
  const count = route[index];
  const next = route[index + 1] ?? null;
  return { route, index, count, name: RESTAURANT_NAMES[count], next,
    nextName: next === null ? null : RESTAURANT_NAMES[next] };
}
