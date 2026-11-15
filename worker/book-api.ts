import { MAX_BOOK_PHOTOS, type BookRecord } from '../src/services/book-types';

export interface BookStore {
  listBooks(): Promise<BookRecord[]>;
  getBook(id: string): Promise<BookRecord | null>;
  saveBook(record: BookRecord): Promise<void>;
}
function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
  });
}

/** Parent Worker authenticates before invoking this isolated metadata handler. */
export async function handleBookRequest(request: Request, store: BookStore): Promise<Response> {
  if (request.method === 'GET') return reply({ books: await store.listBooks() });
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return reply({ error: 'invalid_origin' }, 403);

  const body = await request.json().catch(() => null) as { id?: unknown; name?: unknown; mediaKeys?: unknown } | null;
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const keys = body?.mediaKeys;
  if (!name || name.length > 80 || !Array.isArray(keys) || keys.length > MAX_BOOK_PHOTOS ||
      !keys.every(key => typeof key === 'string' && /^[a-zA-Z0-9_:\-.]{1,160}$/.test(key)) ||
      new Set(keys).size !== keys.length) return reply({ error: 'invalid_book_data' }, 400);

  const editing = body?.id !== undefined;
  if (editing && (typeof body?.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id))) {
    return reply({ error: 'invalid_book_id' }, 400);
  }
  const existing = editing ? await store.getBook(body!.id as string) : null;
  if (editing && !existing) return reply({ error: 'book_not_found' }, 404);
  const now = new Date().toISOString();
  const book: BookRecord = {
    id: existing?.id ?? crypto.randomUUID(), name, mediaKeys: keys as string[],
    createdAt: existing?.createdAt ?? now, updatedAt: now,
  };
  await store.saveBook(book);
  return reply({ book }, editing ? 200 : 201);
}
