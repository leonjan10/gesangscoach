// Generates public/icon-192.png and public/icon-512.png (no dependencies).
// Same motif as public/icon.svg: dark tile, gradient pitch curve, dot.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, px) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// cubic bezier segments in 512-space (from icon.svg path)
const segs = [
  [[86, 300], [150, 300], [160, 180], [220, 180]],
  [[220, 180], [280, 180], [290, 330], [350, 330]],
  [[350, 330], [410, 330], [410, 230], [430, 210]],
];
const pts = [];
for (const [p0, p1, p2, p3] of segs)
  for (let i = 0; i <= 60; i++) {
    const t = i / 60, u = 1 - t;
    pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
const lerp = (a, b, t) => Math.round(a + (b - a) * t);

for (const size of [192, 512]) {
  const s = size / 512;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const X = (x + 0.5) / s, Y = (y + 0.5) / s;
      let r = 15, g = 18, b = 34, a = 255; // background #0f1222 (full-bleed for maskable)
      let d = Infinity;
      for (const [px, py] of pts) d = Math.min(d, Math.hypot(X - px, Y - py));
      const line = Math.max(0, Math.min(1, 17 - d + 0.5));
      const dot = Math.max(0, Math.min(1, 30 - Math.hypot(X - 430, Y - 210) + 0.5));
      const t = Math.max(0, Math.min(1, (X - 86) / 344));
      const cr = lerp(139, 47, t), cg = lerp(124, 212, t), cb = lerp(255, 192, t);
      if (line > 0) { r = lerp(r, cr, line); g = lerp(g, cg, line); b = lerp(b, cb, line); }
      if (dot > 0) { r = lerp(r, 47, dot); g = lerp(g, 212, dot); b = lerp(b, 192, dot); }
      const i = (y * size + x) * 4;
      buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
    }
  writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), png(size, buf));
  console.log('icon', size);
}
