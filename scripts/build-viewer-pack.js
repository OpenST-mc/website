import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import JSZip from 'jszip';
import { brotliCompressSync } from 'node:zlib';

// Nucleation reads a resource pack rather than a packed atlas.
export async function buildViewerPack(directory) {
  const source = await fs.readFile(path.join(directory, 'assets.js'), 'utf8');
  const assets = JSON.parse(source.trim().slice("const assets = JSON.parse('".length, -2));
  const pack = new JSZip();
  const date = new Date('1980-01-01T00:00:00Z');
  const put = (name, value) => pack.file(name, value, { date, createFolders: false });
  put('pack.mcmeta', JSON.stringify({ pack: { pack_format: 15, description: 'OpenST' } }));
  for (const key of ['blockstates', 'models']) {
    for (const [name, model] of Object.entries(assets[key])) {
      put(`assets/minecraft/${key}/${name}.json`, JSON.stringify(model));
    }
  }
  const { data, info } = await sharp(path.join(directory, 'atlas.png'))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (const [name, [left, top, width, height]] of Object.entries(assets.textures)) {
    const isBlock = name.startsWith('block/');
    if (!isBlock && !name.startsWith('entity/')) continue;
    // Keep the first block frame and the whole entity sheet.
    const png = await sharp(data, { raw: info })
      .extract({ left, top, width, height: isBlock ? Math.min(width, height) : height })
      .png()
      .toBuffer();
    put(`assets/minecraft/textures/${name}.png`, png);
  }
  await fs.writeFile(
    path.join(directory, 'models.zip'),
    await pack.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }),
  );
  // Compress across entries so models can share one dictionary.
  const stored = await pack.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
  await fs.writeFile(path.join(directory, 'models.zip.br'), brotliCompressSync(stored));
}
