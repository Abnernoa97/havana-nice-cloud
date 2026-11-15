import type { BookRecord } from '../../services/book-types';

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'No se pudo guardar el book.');
  return data;
}

/** Only names, ordered photo keys and timestamps travel through this API. */
export async function listBooks(): Promise<BookRecord[]> {
  const response = await fetch('/api/books', { credentials: 'same-origin', cache: 'no-store' });
  return (await readJson<{ books: BookRecord[] }>(response)).books;
}

export async function saveBook(input: { id?: string; name: string; mediaKeys: string[] }): Promise<BookRecord> {
  const response = await fetch('/api/books', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  return (await readJson<{ book: BookRecord }>(response)).book;
}
