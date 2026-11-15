/** Metadata only: a Book never duplicates a photo or an offline cache. */
export const MAX_BOOK_PHOTOS = 150;
export interface BookRecord {
  id: string;
  name: string;
  mediaKeys: string[];
  createdAt: string;
  updatedAt: string;
}
