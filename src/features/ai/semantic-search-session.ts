let activeSemanticWorker: Worker | null = null;
export function clearSemanticSearchIndex(): Promise<void> {
  activeSemanticWorker?.terminate();
  activeSemanticWorker = null;
  // Only the semantic-search database; the photo offline cache is separate.
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { resolve(); return; }
    const request = indexedDB.deleteDatabase('hn_semantic_visual_search_v1');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error || new Error('semantic_index_clear_failed'));
    request.onblocked = () => reject(new Error('semantic_index_blocked'));
  });
}

export function setActiveSemanticWorker(worker: Worker | null): void {
  activeSemanticWorker = worker;
}
