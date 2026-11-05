/** Canonical authenticated JSON mutation transport for gallery, folder and trash actions.
 * Matches the exact previous fetch RequestInit. Response parsing, optimistic UI,
 * abort, error recovery and navigation remain in each calling feature.
 */
export type CloudMutationEndpoint =
  | '/api/media/move'
  | '/api/media/group'
  | '/api/folders/update'
  | '/api/folders/group'
  | '/api/folders/reorder'
  | '/api/trash/restore'
  | '/api/trash/delete';

export function postCloudMutation(endpoint: CloudMutationEndpoint, payload: unknown): Promise<Response> {
  return fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
