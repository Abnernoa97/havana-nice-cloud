import type { BookRecord } from '../../src/services/book-types';
import { BOOK_PREFIX } from '../storage/keys';
import { StorageOwner } from '../storage/owner';

export class BookStore extends StorageOwner {
// region books
  // BOOKS metadata lives in its own Durable Object namespace prefix.
  // No catalog revision, Drive writes, thumbnails or offline cache mutations.
  async listBooks(): Promise<BookRecord[]> {
    const entries = await this.ctx.storage.list<BookRecord>({ prefix: BOOK_PREFIX });
    this.auditScan('books','list-books',entries);
    return [...entries.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async getBook(id: string): Promise<BookRecord | null> {
    this.auditPoint('books','book-by-id','readKeys');
    return await this.ctx.storage.get<BookRecord>(BOOK_PREFIX + id) ?? null;
  }
  async saveBook(record: BookRecord): Promise<void> {
    await this.ctx.storage.put(BOOK_PREFIX + record.id, record);
    this.auditPoint('books','book-save','writeKeys');
  }

// endregion books
}
