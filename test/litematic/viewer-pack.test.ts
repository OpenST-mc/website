// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ResourcePack } from 'nucleation';
import sharp from 'sharp';
import { expect, it } from 'vite-plus/test';
import { buildViewerPack } from '../../scripts/build-viewer-pack.js';

it('exports complete entity sheets and only the first frame of animated block textures', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'openst-viewer-pack-'));
  try {
    const assets = {
      blockstates: {},
      models: {},
      textures: {
        'block/nether_portal': [0, 0, 2, 4],
        'entity/witch': [2, 0, 2, 4],
      },
    };
    await writeFile(path.join(directory, 'assets.js'), `const assets = JSON.parse('${JSON.stringify(assets)}')`);
    const top = [15, 30, 45, 255];
    const bottom = [60, 75, 90, 255];
    const pixels = Buffer.from([...Array(8).fill(top).flat(), ...Array(8).fill(bottom).flat()]);
    await sharp(pixels, { raw: { width: 4, height: 4, channels: 4 } })
      .png()
      .toFile(path.join(directory, 'atlas.png'));

    await buildViewerPack(directory);
    const zip = await readFile(path.join(directory, 'models.zip'));
    const pack = ResourcePack.fromBytes(zip as unknown as number[]);
    const entity = 'minecraft:entity/witch';
    const block = 'minecraft:block/nether_portal';
    expect(JSON.parse(pack.listTexturesJson())).toEqual(expect.arrayContaining([entity, block]));
    expect(Buffer.from(pack.getTexturePixelsB64(entity), 'base64')).toEqual(
      Buffer.from([...Array(4).fill(top).flat(), ...Array(4).fill(bottom).flat()]),
    );
    expect(Buffer.from(pack.getTexturePixelsB64(block), 'base64')).toEqual(Buffer.from(Array(4).fill(top).flat()));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
