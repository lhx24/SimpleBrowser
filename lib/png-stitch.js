'use strict';
/*
 * 极简 PNG 编解码 + 纵向拼接（零第三方依赖，Node 内置 zlib 即可）。
 * 用于「滚动长图」：逐屏 capturePage 得到多张视口 PNG，按滚动步进拼成一张完整长图。
 * 支持 8bit、非隔行、color type 0/2/4/6（灰/RGB/灰+Alpha/RGBA），filter 0~4。
 */

const zlib = require('zlib');

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
let CRC_TABLE = null;

function crcTable() {
  if (CRC_TABLE) return CRC_TABLE;
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  CRC_TABLE = t;
  return t;
}

function crc32(buf) {
  const t = crcTable();
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function decodePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.slice(0, 8).equals(SIG)) {
    throw new Error('不是有效的 PNG');
  }
  let off = 8, w = 0, h = 0, depth = 0, color = 0, interlace = 0;
  const idat = [];
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    if (off + 12 + len > buf.length) break;
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; color = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const ch = color === 6 ? 4 : color === 2 ? 3 : color === 0 ? 1 : color === 4 ? 2 : 0;
  if (!w || !h || !ch || depth !== 8 || interlace !== 0) {
    throw new Error('不支持的 PNG 格式（color=' + color + ' depth=' + depth + '）');
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  if (raw.length < h * (stride + 1)) throw new Error('PNG 数据不完整');
  const out = Buffer.alloc(h * stride);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[pos++];
    const line = raw.slice(pos, pos + stride);
    pos += stride;
    const cur = out.slice(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.slice((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0;
      const b = prev ? prev[x] : 0;
      const c = (prev && x >= ch) ? prev[x - ch] : 0;
      let v = line[x];
      if (f === 1) v = (v + a) & 255;
      else if (f === 2) v = (v + b) & 255;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : (pb <= pc ? b : c))) & 255;
      }
      cur[x] = v;
    }
  }
  if (ch === 4) return { width: w, height: h, rgba: out };
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0, j = 0; i < w * h; i++) {
    if (ch === 3) {
      rgba[j++] = out[i * 3]; rgba[j++] = out[i * 3 + 1]; rgba[j++] = out[i * 3 + 2]; rgba[j++] = 255;
    } else if (ch === 1) {
      const g = out[i]; rgba[j++] = g; rgba[j++] = g; rgba[j++] = g; rgba[j++] = 255;
    } else {
      const g = out[i * 2]; rgba[j++] = g; rgba[j++] = g; rgba[j++] = g; rgba[j++] = out[i * 2 + 1];
    }
  }
  return { width: w, height: h, rgba };
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/*
 * shots: [{width, height, rgba}]，按顺序为第 0..n 屏
 * stepPx: 相邻两屏在物理像素上的滚动步进（通常 = 视口高度 × DPR）
 * 超出目标高度的部分自动裁掉，最后一屏不足一屏也只拷贝有效行。
 */
function stitchVertical(shots, width, height, stepPx) {
  const out = Buffer.alloc(width * height * 4, 0);
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const y0 = Math.round(i * stepPx);
    const rows = Math.min(s.height, height - y0);
    if (rows <= 0) continue;
    const copyW = Math.min(s.width, width);
    for (let y = 0; y < rows; y++) {
      s.rgba.copy(out, (y0 + y) * width * 4, y * s.width * 4, y * s.width * 4 + copyW * 4);
    }
  }
  return encodePng(width, height, out);
}

module.exports = { decodePng, encodePng, stitchVertical };
