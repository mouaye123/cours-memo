/**
 * Génération des icônes PWA depuis public/appicon.svg (sharp).
 * Usage : node scripts/icons.mjs
 */
import sharp from 'sharp';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const svgPath = resolve(root, 'public/appicon.svg');
const svg = readFileSync(svgPath);
mkdirSync(join(root, 'public/icons'), { recursive: true });

const jobs = [
  { out: 'public/icons/icon-192.png', size: 192 },
  { out: 'public/icons/icon-512.png', size: 512 },
  { out: 'public/icons/icon-maskable-512.png', size: 512, maskable: true },
  { out: 'public/icons/icon-180.png', size: 180 }, // apple touch
  { out: 'public/favicon.png', size: 64 },
];

for (const job of jobs) {
  let pipeline = sharp(svg, { density: 384 });
  if (job.maskable) {
    // Zone de sécurité maskable : le contenu utile reste dans ~80% central.
    const safe = Math.round(job.size * 0.78);
    const inner = await sharp(svg, { density: 384 })
      .resize(safe, safe)
      .png()
      .toBuffer();
    pipeline = sharp({
      create: {
        width: job.size,
        height: job.size,
        channels: 4,
        background: { r: 99, g: 102, b: 241, alpha: 1 },
      },
    }).composite([{ input: inner, gravity: 'center' }]);
  } else {
    pipeline = pipeline.resize(job.size, job.size);
  }
  await pipeline.png().toFile(resolve(root, job.out));
  console.log(`✓ ${job.out} (${job.size}${job.maskable ? ', maskable' : ''})`);
}
