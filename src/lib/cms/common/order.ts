/** Swaps an item with its neighbour and returns the new order of ids. */
export const moveId = (ids: string[], id: string, direction: -1 | 1) => {
  const index = ids.indexOf(id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= ids.length) return ids;
  const next = [...ids];
  [next[index], next[target]] = [next[target] as string, next[index] as string];
  return next;
};
