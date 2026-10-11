// HAVANA CLOUD 3 — stage version-matched, same-origin WASM runtime for CLIP.
// The files come from the pinned @huggingface/transformers npm package.
// They are NOT downloaded from a CDN when someone uses the app.
import { copyFile, mkdir, stat, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(process.cwd());
const sourceDir = join(root, 'node_modules', '@huggingface', 'transformers', 'dist');
const targetDir = join(root, 'dist', 'client', 'ort');
const names = [
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
];

await mkdir(targetDir, { recursive: true });
for (const name of names) {
  const src = join(sourceDir, name);
  const dst = join(targetDir, name);
  const original = await stat(src).catch(() => {
    throw new Error('ONNX asset not included in installed transformers package: ' + name);
  });
  if (original.size < (name.endsWith('.wasm') ? 5_000_000 : 10_000)) {
    throw new Error('ONNX runtime asset is unexpectedly small: ' + name);
  }
  if (original.size >= 25 * 1024 * 1024) {
    throw new Error('ONNX runtime asset is over Cloudflare static-file limit: ' + name);
  }
  await copyFile(src, dst);
  const copied = await stat(dst);
  if (copied.size !== original.size) {
    throw new Error('ONNX runtime asset copy incomplete: ' + name);
  }
  // Byte-for-byte matching package version is required by ONNX Runtime.
  const checksum = (data) => createHash('sha256').update(data).digest('hex');
  const [originalBytes, copiedBytes] = await Promise.all([readFile(src), readFile(dst)]);
  if (checksum(originalBytes) !== checksum(copiedBytes)) {
    throw new Error('ONNX runtime asset copy checksum mismatch: ' + name);
  }
  console.log('Same-origin ONNX runtime:', name, copied.size, 'bytes, verified');
}
