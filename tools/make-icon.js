'use strict';
/*
 * 简网品牌标志生成器（零第三方依赖）
 *
 * 设计：三色「旋转折面环」——抽象品牌 mark，不画浏览器窗口等功能图标
 *   · 三段扭转收放的粗丝带围成环，段内做折面明暗，营造 Edge / DeepSeek 式的立体流动感
 *   · 三色以内：青 #22D3EE / 蓝 #3B82F6 / 紫 #8B5CF6（+ 白色高光与同色系深浅）
 *   · 中心圆角菱形「网眼结点」：呼应「简网」，也是小尺寸的识别锚点
 *   · 透明底独立符号，无背景板；按尺寸分级简化，16px 仍可辨识
 *
 * 输出：assets/app.ico(16/24/32/48/64/128/256)、app.png(256)、tray.png(32)、icon.svg
 * 用法：node tools/make-icon.js
 */
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const OUT = path.join(__dirname, '..', 'assets');
fs.mkdirSync(OUT, { recursive: true });

/* ---------- 几何与配色 ---------- */
const clamp = (x, a, b) => x < a ? a : (x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;

// 三种色相：青 → 蓝 → 紫（同色系深浅与白色高光不计入）
const SEG_COLORS = [
  [34, 211, 238],   // #22D3EE 青
  [59, 130, 246],   // #3B82F6 蓝
  [139, 92, 246]    // #8B5CF6 紫
];
const NODE_COLOR = [37, 99, 235]; // #2563EB 蓝的深调，中心网眼结点

const TAU = Math.PI * 2;
const SEG = TAU / 3;
const GAP = 0.032;   // 段间折缝（占单段比例）
const SKEW = 0.115;  // 缝边随半径倾斜，形成折面斜切

function ringRadii(q) {
  return { rin: 0.170 + 0.052 * q, rout: 0.388 + 0.052 * q };
}

// level: 0=最小尺寸（纯三段色块）, 1=加折面明暗, 2=再加折边高光与结点
function shade(u, v, level) {
  const dx = u - 0.5, dy = v - 0.5;
  const rho = Math.hypot(dx, dy);
  if (rho > 0.49) return [0, 0, 0, 0];

  let th = Math.atan2(dy, dx);                       // 屏幕坐标：正角顺时针
  const t = (th + Math.PI / 2 + TAU) % TAU;          // 从正上方起算
  const k = Math.min(2, Math.floor(t / SEG));
  const q = (t - k * SEG) / SEG;

  const { rin, rout } = ringRadii(q);
  const band = (rho - rin) / (rout - rin);           // 0=内缘 1=外缘
  if (band < 0 || band > 1) {
    // 中心网眼结点：旋转 45° 的圆角菱形
    if (level >= 1) {
      const rx = (dx + dy) / Math.SQRT2, ry = (dy - dx) / Math.SQRT2;
      const R = 0.088;
      if (Math.pow(Math.abs(rx) / R, 4) + Math.pow(Math.abs(ry) / R, 4) <= 1) {
        const s = 0.90 + 0.18 * (1 - Math.abs(ry) / R);
        return [NODE_COLOR[0] * s, NODE_COLOR[1] * s, NODE_COLOR[2] * s, 1];
      }
    }
    return [0, 0, 0, 0];
  }

  // 折缝：边界随半径斜切，做出折纸感
  const qe = q + SKEW * (band - 0.5);
  if (qe < GAP || qe > 1 - GAP) return [0, 0, 0, 0];

  const base = SEG_COLORS[k];
  let k2 = 1;
  if (level >= 1) {
    // 沿段方向明暗（折面受光）+ 外亮内暗（带厚度）
    k2 = (0.80 + 0.32 * qe) * (0.90 + 0.18 * band);
  }
  let r = base[0] * k2, g = base[1] * k2, b = base[2] * k2;

  if (level >= 2) {
    // 段起始端折边高光
    const edge = clamp(1 - (qe - GAP) / 0.11, 0, 1) * clamp(band * 2.2, 0, 1);
    const hl = 0.34 * edge * edge;
    r = mix(r, 255, hl); g = mix(g, 255, hl); b = mix(b, 255, hl);
  }
  return [r, g, b, 1];
}

/* ---------- 超采样栅格化 ---------- */
function render(S, level) {
  const SS = S <= 48 ? 4 : 3;
  const N = S * SS;
  const acc = new Float32Array(S * S * 4);
  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) / N;
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const [r, g, b, a] = shade(u, v, level);
      if (a <= 0) continue;
      const o = (Math.floor(y / SS) * S + Math.floor(x / SS)) * 4;
      acc[o] += r * a; acc[o + 1] += g * a; acc[o + 2] += b * a; acc[o + 3] += a;
    }
  }
  const stride = S * 4 + 1, raw = Buffer.alloc(stride * S);
  const total = SS * SS;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4, p = y * stride + 1 + x * 4;
    const a = acc[o + 3] / total;
    const ch = x => clamp(Math.round(x), 0, 255); // Buffer 会回绕 >255 的值，必须钳制
    raw[p] = a > 0 ? ch(acc[o] / acc[o + 3]) : 0;
    raw[p + 1] = a > 0 ? ch(acc[o + 1] / acc[o + 3]) : 0;
    raw[p + 2] = a > 0 ? ch(acc[o + 2] / acc[o + 3]) : 0;
    raw[p + 3] = Math.round(a * 255);
  }
  return pngFromRaw(raw, S);
}

/* ---------- PNG 编码 ---------- */
let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function pngFromRaw(raw, S) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/* ---------- ICO 打包（PNG 压缩条目，Vista+ 支持） ---------- */
function makeIco(entries) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(entries.length, 4);
  let off = 6 + 16 * entries.length;
  const dirs = entries.map(function (e) {
    const d = Buffer.alloc(16);
    d[0] = e.size >= 256 ? 0 : e.size;
    d[1] = d[0]; d[2] = 0; d[3] = 0;
    d.writeUInt16LE(1, 4); d.writeUInt16LE(32, 6);
    d.writeUInt32LE(e.png.length, 8); d.writeUInt32LE(off, 12);
    off += e.png.length;
    return d;
  });
  return Buffer.concat([head, ...dirs, ...entries.map(e => e.png)]);
}

/* ---------- SVG 矢量源（与栅格版同几何） ---------- */
function hex(c) { return '#' + c.map(x => Math.round(x).toString(16).padStart(2, '0')).join(''); }
function lighten(c, k) { return c.map(x => Math.min(255, Math.round(x * k))); }

function segmentPath(k) {
  const a0 = -Math.PI / 2 + k * SEG;
  const N = 56, outer = [], inner = [];
  for (let i = 0; i <= N; i++) {
    const q = GAP + (1 - 2 * GAP) * i / N;
    // 与栅格版一致：外缘比内缘多转 SKEW*SEG，缝边因此斜切成折面
    const qo = q - SKEW / 2, qi = q + SKEW / 2;
    const ao = a0 + qo * SEG, ai = a0 + qi * SEG;
    const rout = ringRadii(qo).rout, rin = ringRadii(qi).rin;
    outer.push([128 + 256 * rout * Math.cos(ao), 128 + 256 * rout * Math.sin(ao)]);
    inner.push([128 + 256 * rin * Math.cos(ai), 128 + 256 * rin * Math.sin(ai)]);
  }
  const fmt = p => p[0].toFixed(2) + ' ' + p[1].toFixed(2);
  return 'M' + fmt(outer[0]) + ' L' + outer.slice(1).map(fmt).join(' L') +
    ' L' + inner.reverse().map(fmt).join(' L') + ' Z';
}
function segmentGradient(k) {
  const a0 = -Math.PI / 2 + k * SEG;
  const q0 = GAP, q1 = 1 - GAP;
  const r0 = 0.170 + 0.052 * q0 + (0.388 - 0.170) / 2;
  const r1 = 0.170 + 0.052 * q1 + (0.388 - 0.170) / 2;
  const c = SEG_COLORS[k];
  return { id: 'g' + k,
    x1: (128 + 256 * r0 * Math.cos(a0 + q0 * SEG)).toFixed(1),
    y1: (128 + 256 * r0 * Math.sin(a0 + q0 * SEG)).toFixed(1),
    x2: (128 + 256 * r1 * Math.cos(a0 + q1 * SEG)).toFixed(1),
    y2: (128 + 256 * r1 * Math.sin(a0 + q1 * SEG)).toFixed(1),
    from: hex(lighten(c, 0.80)), to: hex(lighten(c, 1.12)) };
}
const grads = [0, 1, 2].map(segmentGradient);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <!-- 简网：三色旋转折面环。三段=简，收放旋转=网，中心菱形=网眼结点 -->
  <defs>
${grads.map(g => `    <linearGradient id="${g.id}" gradientUnits="userSpaceOnUse" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}">
      <stop offset="0" stop-color="${g.from}"/><stop offset="1" stop-color="${g.to}"/>
    </linearGradient>`).join('\n')}
  </defs>
${[0, 1, 2].map(k => `  <path d="${segmentPath(k)}" fill="url(#g${k})"/>`).join('\n')}
  <rect x="106.2" y="106.2" width="43.6" height="43.6" rx="7" transform="rotate(45 128 128)" fill="${hex(NODE_COLOR)}"/>
</svg>
`;

/* ---------- 生成 ---------- */
const sizes = [16, 24, 32, 48, 64, 128, 256];
const entries = sizes.map(function (s) {
  return { size: s, png: render(s, s >= 64 ? 2 : (s >= 32 ? 1 : 0)) };
});
fs.writeFileSync(path.join(OUT, 'app.ico'), makeIco(entries));
fs.writeFileSync(path.join(OUT, 'app.png'), entries[entries.length - 1].png);
fs.writeFileSync(path.join(OUT, 'tray.png'), entries[2].png);
fs.writeFileSync(path.join(OUT, 'icon.svg'), svg, 'utf8');
console.log('[icon] generated:', sizes.join('/'), 'ico', fs.statSync(path.join(OUT, 'app.ico')).size, 'bytes');
