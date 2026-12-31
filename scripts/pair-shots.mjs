import fs from 'node:fs'; import sharp from 'sharp';
const [, , from, to] = process.argv; fs.mkdirSync(to, { recursive: true });
for (const f of fs.readdirSync(`${from}/after`)) {
  const imgs = await Promise.all(['before', 'after'].map((k) => sharp(`${from}/${k}/${f}`).toBuffer({ resolveWithObject: true })));
  const { width: w, height: h } = imgs[0].info, across = h > w;
  await sharp({ create: { width: across ? 2 * w + 20 : w, height: across ? h : 2 * h + 20, channels: 3, background: '#fff' } })
    .composite(imgs.map((i, n) => ({ input: i.data, left: across ? n * (w + 20) : 0, top: across ? 0 : n * (h + 20) }))).jpeg({ quality: 90 }).toFile(`${to}/${f.replace('.png', '.jpg')}`);
}
