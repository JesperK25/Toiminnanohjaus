/**
 * Moves one item of a list from index `from` to index `to`. Immutable.
 * Indices outside the list are clamped. Returns the same array when nothing moves.
 */
export function reorder<T>(list: readonly T[], from: number, to: number): readonly T[] {
  if (list.length === 0) return list;
  const last = list.length - 1;
  const src = Math.min(Math.max(Math.trunc(from), 0), last);
  const dst = Math.min(Math.max(Math.trunc(to), 0), last);
  if (src === dst) return list;

  const next = list.slice();
  const [item] = next.splice(src, 1);
  next.splice(dst, 0, item as T);
  return next;
}
