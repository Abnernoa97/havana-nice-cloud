import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('BOOK uses a single HAVANA V2 StPageFlip reader, never multiple flip engines', () => {
  const reader = read('src/features/books/BooksPageFlip.tsx');
  const screen = read('src/features/books/BooksScreen.tsx');
  const bookCss = read('src/styles/books/v2-reader.css');
  const shellCss = read('src/styles/books/screen.css');
  assert.equal((reader.match(/new PageFlip\(/g) || []).length, 1);
  assert.match(reader, /flip\.updateFromHtml\(next\)/);
  assert.match(reader, /getFlipController\(\)\.flip/);
  assert.match(reader, /flippingTime:650/);
  assert.match(reader, /maxShadowOpacity:0\.72/);
  assert.match(reader, /showCover:false/);
  assert.match(reader, /data-density="soft"/);
  assert.match(screen, /<BooksPageFlip/);
  assert.match(screen, /lazy\(\(\) => import\('\.\/BooksPageFlip'\)\)/);
  assert.match(screen, /<Suspense/);
  assert.doesNotMatch(screen, /^import BooksPageFlip from/m);
  assert.match(bookCss, /\.hn-book-photo/);
  assert.match(bookCss, /\.hn-book-stage/);
  assert.doesNotMatch(shellCss, /\.hnBooksStage\s*\{/);
  assert.equal(existsSync(new URL('../src/styles/books/st-page-flip.css', import.meta.url)), false);
  assert.equal(existsSync(new URL('../src/features/books/MagazinePageCurl.tsx', import.meta.url)), false);
  assert.equal(existsSync(new URL('../src/styles/books/page-curl.css', import.meta.url)), false);
});

test('BOOK renders references from the existing preview endpoint, not copies', () => {
  const reader = read('src/features/books/BooksPageFlip.tsx');
  const store = read('src/features/books/book-api.ts');
  const types = read('src/services/book-types.ts');
  assert.match(reader, /\/api\/media\//);
  assert.match(reader, /encodeURIComponent\(id\)/);
  assert.match(reader, /fit:index===0\?'cover':'contain'/);
  assert.match(reader, /const count=pages\.length\+1/);
  assert.match(types, /MAX_BOOK_PHOTOS = 150/);
  assert.doesNotMatch(store, /FileReader|FormData|OPFS|Blob/);
});
