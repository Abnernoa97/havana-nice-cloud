/** Pure optimistic rollback for BOTH Trash mutations.
 * Keep failed media at the front only when the key is not already visible.
 * This preserves the previous two identical App.tsx implementations, without
 * adding an HTTP request, timer or a second mutation queue.
 */
export function prependMissingTrashItems<T extends { key: string }>(
  current: T[],
  failedOriginals: T[],
): T[] {
  const currentKeys = new Set(current.map((item) => item.key));
  return [
    ...failedOriginals.filter((item) => !currentKeys.has(item.key)),
    ...current,
  ];
}
