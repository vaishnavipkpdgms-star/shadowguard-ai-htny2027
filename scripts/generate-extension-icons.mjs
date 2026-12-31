import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Generates crisp, dependency-free PNG toolbar icons for the AegisMask Chrome
 * Extension across 16px, 32px, 48px, and 128px in all three icon states:
 *   - active (navy shield + emerald dot)
 *   - nudge  (navy shield + amber dot)
 *   - alert  (navy shield + rose dot)
 */

const OUT_DIR = path.resolve(process.cwd(), 'extension/icons');
const SIZES = [16, 32, 48, 128];

const STATES = {
  active: [5, 150, 105], // #059669 Safe Emerald
  nudge: [217, 119, 6],  // #D97706 Nudge Amber
  alert: [220, 38, 38],  // #DC2626 Escalation Rose
};

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function insideShield(nx, ny) {
  // Normalized 0..40 shield silhouette matching AegisLogo.tsx
  if (ny < 3.5 || ny > 36.5) return false;
  if (ny <= 19.5) {
    return nx >= 5.5 && nx <= 34.5;
  }
  const t = (ny - 19.5) / 17.0; // 0..1
  const halfWidth = 14.5 * Math.pow(Math.max(0, 1 - t), 0.72);
  return Math.abs(nx - 20) <= halfWidth;
}

function insideRoundedRect(nx, ny, x, y, w, h, r) {
  const cx = Math.max(x + r, Math.min(nx, x + w - r));
  const cy = Math.max(y + r, Math.min(ny, y + h - r));
  const dx = nx - cx;
  const dy = ny - cy;
  return dx * dx + dy * dy <= r * r;
}

function sampleIconPixel(nx, ny, dotRgb) {
  // Outer white ring around state dot
  const ddx = nx - 30.8;
  const ddy = ny - 30.2;
  const dotDist = Math.sqrt(ddx * ddx + ddy * ddy);
  if (dotDist <= 6.2) return [...dotRgb, 255];
  if (dotDist <= 8.2) return [255, 255, 255, 255];

  if (!insideShield(nx, ny)) return [0, 0, 0, 0];

  // Two protective visor mask bars
  if (insideRoundedRect(nx, ny, 11, 14.2, 18, 3.8, 1.8)) {
    return [255, 255, 255, 255];
  }
  if (insideRoundedRect(nx, ny, 13, 20.0, 14, 3.3, 1.6)) {
    return [147, 197, 253, 255]; // #93C5FD
  }

  // Primary Navy #0F172A shield fill
  return [15, 23, 42, 255];
}

function renderIcon(size, dotRgb) {
  const rgba = Buffer.alloc(size * size * 4);
  const sub = 3; // 3x3 supersampling for crisp edges
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < sub; sy += 1) {
        for (let sx = 0; sx < sub; sx += 1) {
          const nx = ((x + (sx + 0.5) / sub) / size) * 40;
          const ny = ((y + (sy + 0.5) / sub) / size) * 40;
          const [pr, pg, pb, pa] = sampleIconPixel(nx, ny, dotRgb);
          const alpha = pa / 255;
          r += pr * alpha;
          g += pg * alpha;
          b += pb * alpha;
          a += pa;
        }
      }
      const idx = (y * size + x) * 4;
      const samples = sub * sub;
      const outA = a / samples;
      if (outA > 0) {
        rgba[idx] = Math.round(r / (a / 255));
        rgba[idx + 1] = Math.round(g / (a / 255));
        rgba[idx + 2] = Math.round(b / (a / 255));
        rgba[idx + 3] = Math.round(outA);
      }
    }
  }
  return encodePng(size, size, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const [state, rgb] of Object.entries(STATES)) {
  for (const size of SIZES) {
    const outPath = path.join(OUT_DIR, `aegismask-${state}-${size}.png`);
    fs.writeFileSync(outPath, renderIcon(size, rgb));
  }
}
console.log(`Generated ${Object.keys(STATES).length * SIZES.length} extension icons in extension/icons/`);
