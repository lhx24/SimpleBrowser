'use strict';

/*
 * 纯 Node 的 Motion-JPEG AVI 封装（零第三方依赖）。
 * 输入是 CDP Page.startScreencast 产出的 JPEG 帧，无需视频编码器。
 * 输出的 .avi 可被 Windows 媒体播放器 / VLC / PotPlayer 等常见播放器打开。
 */

function jpegSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
    }
    i += 2 + len;
  }
  return null;
}

function fourcc(s) { return Buffer.from(s, 'ascii'); }

// RIFF chunk：FOURCC + 小端长度 + 数据 + 偶数字节补齐
function chunk(id, data) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 4, 'ascii');
  head.writeUInt32LE(data.length, 4);
  const pad = data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0);
  return Buffer.concat([head, data, pad]);
}

function list(id, data) {
  return chunk('LIST', Buffer.concat([fourcc(id), data]));
}

function avih(frames, width, height, fps) {
  const b = Buffer.alloc(56);
  b.writeUInt32LE(Math.round(1000000 / fps), 0);   // dwMicroSecPerFrame
  b.writeUInt32LE(0, 4);                           // dwMaxBytesPerSec
  b.writeUInt32LE(0, 8);                           // dwPaddingGranularity
  b.writeUInt32LE(0x10, 12);                       // AVIF_HASINDEX
  b.writeUInt32LE(frames, 16);                     // dwTotalFrames
  b.writeUInt32LE(0, 20);
  b.writeUInt32LE(1, 24);                          // dwStreams
  b.writeUInt32LE(width * height * 3, 28);         // dwSuggestedBufferSize
  b.writeUInt32LE(width, 32);
  b.writeUInt32LE(height, 36);
  return chunk('avih', b);
}

function strh(frames, fps) {
  const b = Buffer.alloc(56);
  b.write('vids', 0, 4, 'ascii');
  b.write('MJPG', 4, 4, 'ascii');
  b.writeUInt32LE(0, 8);                           // dwFlags
  b.writeUInt16LE(0, 12);                          // wPriority
  b.writeUInt16LE(0, 14);                          // wLanguage
  b.writeUInt32LE(0, 16);                          // dwInitialFrames
  b.writeUInt32LE(1, 20);                          // dwScale
  b.writeUInt32LE(fps, 24);                        // dwRate
  b.writeUInt32LE(0, 28);                          // dwStart
  b.writeUInt32LE(frames, 32);                     // dwLength
  b.writeUInt32LE(0, 36);                          // dwSuggestedBufferSize
  b.writeUInt32LE(0xffffffff, 40);                 // dwQuality
  b.writeUInt32LE(0, 44);                          // dwSampleSize
  return chunk('strh', b);
}

function strf(width, height) {
  const b = Buffer.alloc(40);
  b.writeUInt32LE(40, 0);                          // biSize
  b.writeInt32LE(width, 4);
  b.writeInt32LE(height, 8);
  b.writeUInt16LE(1, 12);                          // biPlanes
  b.writeUInt16LE(24, 14);                         // biBitCount
  b.write('MJPG', 16, 4, 'ascii');                 // biCompression
  b.writeUInt32LE(width * height * 3, 20);
  return chunk('strf', b);
}

function writeMjpegAvi(frames, fps) {
  const usable = (Array.isArray(frames) ? frames : []).filter(function (f) {
    return Buffer.isBuffer(f) && jpegSize(f);
  });
  if (!usable.length) throw new Error('没有可用的视频帧');
  const size = jpegSize(usable[0]);
  const same = usable.filter(function (f) {
    const s = jpegSize(f);
    return s && s.width === size.width && s.height === size.height;
  });
  const rate = Math.max(1, Math.min(60, Math.round(fps || 10)));
  const hdrl = list('hdrl', Buffer.concat([
    avih(same.length, size.width, size.height, rate),
    list('strl', Buffer.concat([strh(same.length, rate), strf(size.width, size.height)]))
  ]));

  const idx = [];
  let offset = 4; // 相对 movi 列表数据起点（'movi' 四字符之后）
  const moviChunks = same.map(function (f) {
    const c = chunk('00dc', f);
    idx.push({ id: '00dc', flags: 0x10, offset: offset, size: f.length });
    offset += c.length;
    return c;
  });
  const movi = list('movi', Buffer.concat(moviChunks));

  const idxBuf = Buffer.alloc(same.length * 16);
  idx.forEach(function (e, i) {
    idxBuf.write(e.id, i * 16, 4, 'ascii');
    idxBuf.writeUInt32LE(e.flags, i * 16 + 4);
    idxBuf.writeUInt32LE(e.offset, i * 16 + 8);
    idxBuf.writeUInt32LE(e.size, i * 16 + 12);
  });

  const body = Buffer.concat([fourcc('AVI '), hdrl, movi, chunk('idx1', idxBuf)]);
  const head = Buffer.alloc(8);
  head.write('RIFF', 0, 4, 'ascii');
  head.writeUInt32LE(body.length, 4);
  return { buffer: Buffer.concat([head, body]), frames: same.length, width: size.width, height: size.height, fps: rate };
}

module.exports = { writeMjpegAvi: writeMjpegAvi, jpegSize: jpegSize };
