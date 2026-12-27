/** All App history entries retain the current URL and empty title. */
export function pushHistoryEntry(state: Record<string, unknown>) {
  window.history.pushState(state, '', window.location.href);
}

export function replaceHistoryEntry(state: Record<string, unknown>) {
  window.history.replaceState(state, '', window.location.href);
}
