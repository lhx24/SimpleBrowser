'use strict';
/*
 * 生成桌面快捷方式 简网.lnk（手写 Shell Link 二进制，零第三方依赖、无需 COM）
 * 路径全为 ASCII，显示名「简网」来自 .lnk 文件名，图标取自 exe 的 0 号资源
 * 用法：node tools/make-shortcut.js
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const DIST = path.join(__dirname, '..', 'dist', 'SimpleWeb');
const EXE = path.join(DIST, 'SimpleWeb.exe');
const DESKTOP = path.join(process.env.USERPROFILE || os.homedir(), 'Desktop');
const LNK = path.join(DESKTOP, '\u7b80\u7f51.lnk'); // 简网.lnk

// ShellLinkHeader (76 bytes)
const CLSID = Buffer.from([
  0x01, 0x14, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00,
  0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46
]);
const HAS_LINK_INFO = 0x01, HAS_WORKING_DIR = 0x10, HAS_ICON_LOCATION = 0x40;

function stringData(str) {
  const s = Buffer.from(str, 'ascii');
  const n = Buffer.alloc(2);
  n.writeUInt16LE(s.length);
  return Buffer.concat([n, s]);
}

function buildLinkInfo(target) {
  const volumeID = Buffer.alloc(17);
  volumeID.writeUInt32LE(17, 0);          // VolumeIDSize
  volumeID.writeUInt32LE(3, 4);           // DRIVE_FIXED
  volumeID.writeUInt32LE(0, 8);           // DriveSerialNumber
  volumeID.writeUInt32LE(0x10, 12);       // VolumeLabelOffset（空标签）
  volumeID[16] = 0;

  const local = Buffer.from(target + '\0', 'ascii');
  const suffix = Buffer.from([0]);        // CommonPathSuffix（空）
  const headerSize = 0x1C;
  const volumeOffset = headerSize;
  const localOffset = volumeOffset + volumeID.length;
  const suffixOffset = localOffset + local.length;
  const total = suffixOffset + suffix.length;

  const h = Buffer.alloc(headerSize);
  h.writeUInt32LE(total, 0);
  h.writeUInt32LE(headerSize, 4);
  h.writeUInt32LE(0x01, 8);              // VolumeIDAndLocalBasePath
  h.writeUInt32LE(volumeOffset, 12);
  h.writeUInt32LE(localOffset, 16);
  h.writeUInt32LE(0, 20);                // CommonNetworkRelativeLinkOffset
  h.writeUInt32LE(suffixOffset, 24);
  return Buffer.concat([h, volumeID, local, suffix]);
}

function makeLnk(target, workingDir, iconLocation) {
  const h = Buffer.alloc(76);
  h.writeUInt32LE(0x4C, 0);
  CLSID.copy(h, 4);
  h.writeUInt32LE(HAS_LINK_INFO | HAS_WORKING_DIR | HAS_ICON_LOCATION, 20);
  h.writeUInt32LE(0x20, 24);             // FILE_ATTRIBUTE_ARCHIVE
  // CreationTime / AccessTime / WriteTime 全 0
  h.writeUInt32LE(0, 60);                // FileSize
  h.writeUInt32LE(0, 64);                // IconIndex
  h.writeUInt32LE(1, 68);                // SW_SHOWNORMAL
  h.writeUInt16LE(0, 72);                // HotKey
  // Reserved1/2/3 保持 0

  return Buffer.concat([
    h,
    buildLinkInfo(target),
    stringData(workingDir),
    stringData(iconLocation),
    Buffer.alloc(4)                      // ExtraData TerminalBlock
  ]);
}

if (!fs.existsSync(EXE)) throw new Error('找不到发行版 exe：' + EXE);
const buf = makeLnk(EXE, DIST, EXE + ',0');
fs.writeFileSync(LNK, buf);
console.log('[shortcut] 已生成 ' + LNK + ' (' + buf.length + ' bytes)');
console.log('[shortcut] 目标 ' + EXE);
