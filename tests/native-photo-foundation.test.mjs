import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root='android/app/src/main/java/com/havananice/cloud/';
const read=p=>readFileSync(new URL('../'+root+p,import.meta.url),'utf8');
test('native photo foundation has one private inventory and verified file commit boundary',()=>{
 const store=read('NativePhotoStore.kt'),files=read('NativePhotoFiles.kt');
 assert.match(store,/SQLiteOpenHelper/);
 assert.match(store,/context\.applicationContext\.filesDir/);
 assert.match(store,/id=\? AND account_id=\? AND media_key=\? AND revision=\? AND kind=\?/);
 assert.match(store,/NativePhotoFiles\.verify\(file, saved\.bytes, saved\.sha\)/);
 assert.ok(store.indexOf('NativePhotoFiles.writeVerified(root, source, bytes, sha)')<store.indexOf('writableDatabase.insertWithOnConflict'));
 assert.match(store,/NativePhotoFiles\.PILOT_BYTES - bytes/);
 assert.match(store,/root\.usableSpace < bytes \+ NativePhotoFiles\.FREE_RESERVE_BYTES/);
 assert.ok(files.indexOf('output.fd.sync()')<files.indexOf('check(verify(temp, bytes, sha))'));
 assert.ok(files.indexOf('check(verify(temp, bytes, sha))')<files.indexOf('temp.renameTo(final)'));
 assert.doesNotMatch(store,/DROP TABLE|deleteRecursively|clearCache\(|clearHistory\(/);
 assert.doesNotMatch(read('MainActivity.kt'),/NativePhotoStore|NativePhotoFiles/);
});
