/**
 * Generates crisp anti-aliased blue-and-white PNG icons for the Chrome Extension:
 * src/assets/icons/icon16.png, icon32.png, icon48.png, icon128.png
 * Zero external dependencies — uses pure Node.js zlib and RGBA supersampling.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZES = [16, 32, 48, 128];
const OUT_DIR = path.resolve(process.cwd(), 'src', 'assets', 'icons');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type 0
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function roundedRectSDF(nx, ny, halfW, halfH, r) {
  const dx = Math.abs(nx) - halfW + r;
  const dy = Math.abs(ny) - halfH + r;
  const outDist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inDist = Math.min(Math.max(dx, dy), 0);
  return outDist + inDist - r;
}

/**
 * Signed distance approximation for a clean water drop centered slightly below origin.
 * Coordinates normalized to [-1, 1].
 */
function insideDroplet(nx, ny) {
  // Shift vertically so droplet is balanced inside badge
  const y = ny + 0.04;
  // Top tip at y = -0.52, bottom bulb center at y = 0.16, radius = 0.34
  const cy = 0.17;
  const r = 0.33;
  const tipY = -0.52;

  if (y >= cy) {
    return Math.hypot(nx, y - cy) <= r;
  }
  if (y < tipY) {
    return false;
  }
  // Smooth tangent cone-to-circle profile
  const t = (y - tipY) / (cy - tipY); // 0 at tip, 1 at bulb equator
  const halfWidth = r * Math.pow(t, 0.85);
  return Math.abs(nx) <= halfWidth;
}

/**
 * Checkmark / maintenance ring accent inside the white droplet (subtle blue checkmark)
 */
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

function insideCheckmark(nx, ny) {
  const d1 = distToSegment(nx, ny, -0.14, 0.16, -0.03, 0.27);
  const d2 = distToSegment(nx, ny, -0.03, 0.27, 0.16, 0.05);
  return Math.min(d1, d2) <= 0.055;
}

function samplePixel(nx, ny) {
  // Rounded square badge
  const bgDist = roundedRectSDF(nx, ny, 0.88, 0.88, 0.30);
  if (bgDist > 0) {
    return [0, 0, 0, 0];
  }

  // Blue gradient: #1E40AF (top-left) -> #2563EB (bottom-right)
  const gradT = clamp((nx + ny + 1.8) / 3.6);
  let r = mix(29, 37, gradT);
  let g = mix(78, 99, gradT);
  let b = mix(216, 235, gradT);

  // Subtle top inner sheen
  if (bgDist > -0.05) {
    r = mix(r, 147, 0.25);
    g = mix(g, 197, 0.25);
    b = mix(b, 253, 0.25);
  }

  // Soft outer ring inside badge
  const ringDist = Math.abs(Math.hypot(nx, ny) - 0.66);
  if (ringDist < 0.025) {
    r = mix(r, 191, 0.28);
    g = mix(g, 219, 0.28);
    b = mix(b, 254, 0.28);
  }

  // White water droplet
  if (insideDroplet(nx, ny)) {
    if (insideCheckmark(nx, ny)) {
      // Crisp primary blue checkmark inside droplet
      return [29, 78, 216, 255];
    }
    // Subtle ice-blue shading on lower right of droplet
    const shade = clamp((nx + ny) * 0.25);
    return [
      Math.round(mix(255, 239, shade)),
      Math.round(mix(255, 246, shade)),
      255,
      255
    ];
  }

  return [Math.round(r), Math.round(g), Math.round(b), 255];
}

function renderIcon(size) {
  const ss = 4; // 4x4 supersampling per pixel for smooth edges
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss;
          const py = y + (sy + 0.5) / ss;
          const nx = (px / size) * 2 - 1;
          const ny = (py / size) * 2 - 1;
          const [sr, sg, sb, sa] = samplePixel(nx, ny);
          const alpha = sa / 255;
          accR += sr * alpha;
          accG += sg * alpha;
          accB += sb * alpha;
          accA += sa;
        }
      }

      const samples = ss * ss;
      const outA = accA / samples;
      const idx = (y * size + x) * 4;
      if (outA > 0) {
        const aNorm = outA / 255;
        rgba[idx] = Math.round(clamp(accR / samples / aNorm, 0, 255));
        rgba[idx + 1] = Math.round(clamp(accG / samples / aNorm, 0, 255));
        rgba[idx + 2] = Math.round(clamp(accB / samples / aNorm, 0, 255));
        rgba[idx + 3] = Math.round(clamp(outA, 0, 255));
      }
    }
  }

  return encodePNG(size, size, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const png = renderIcon(size);
  const outPath = path.join(OUT_DIR, `icon${size}.png`);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${png.length} bytes)`);
}
