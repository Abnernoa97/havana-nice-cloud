import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readFileSync('src/app/App.tsx','utf8');
const toolbar=readFileSync('src/features/gallery/GalleryToolbar.tsx','utf8');
test('Gallery toolbar is a pure visual feature and state transitions stay in App',()=>{
  assert.equal((app.match(/<GalleryToolbar\b/g)||[]).length,1);
  assert.equal((toolbar.match(/<header className="galleryHeader"/g)||[]).length,1);
  assert.match(toolbar,/GallerySearchBar/);
  assert.match(toolbar,/GalleryViewMenu/);
  for(const label of ['DESCARGAR','MOVER','BORRAR']) assert.ok(toolbar.includes(label));
  const tabs=readFileSync('src/components/common/CloudLibraryTabs.tsx','utf8');
  assert.match(toolbar, /<CloudLibraryTabs active="albums" onBooks=\{onBooks\}/);
  assert.ok(tabs.includes("label: 'Álbumes'") && tabs.includes("label: 'Book'"));
  assert.doesNotMatch(tabs,/fetch\(|window\.history|indexedDB|localStorage/);
  assert.match(app,/onDelete=\{\(\) => requestDeleteMedia\(selectedMediaKeys\)\}/);
  assert.match(app,/onChangeDensity=\{\(density\) => \{/);
  assert.doesNotMatch(toolbar,/fetch\(|window\.history|indexedDB|localStorage|setSelectedMediaKeys/);
});
