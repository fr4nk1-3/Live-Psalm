/**
 * Build a Debian package for Live Psalms without fpm.
 *
 * electron-builder needs `fpm` (a Ruby tool) to produce .deb files and cannot
 * run it on Windows, but the staged app in dist_electron/linux-unpacked is
 * already complete. A .deb is just an `ar` archive holding debian-binary,
 * control.tar.gz and data.tar.gz, so this script writes all three directly.
 *
 * Usage: node build/make-deb.cjs
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const APP_DIR = path.join(ROOT, 'dist_electron', 'linux-unpacked');
const ICON_DIR = path.join(ROOT, 'build', 'icons');
const POSTINST = path.join(ROOT, 'electron', 'linux-after-install.sh');
const OUT = path.join(ROOT, 'dist_electron', 'LivePsalms-Ubuntu-amd64.deb');

const PKG_NAME = 'live-psalms';
const VERSION = require(path.join(ROOT, 'package.json')).version;
const INSTALL_DIR = '/opt/Live Psalms';

// ---------------------------------------------------------------- tar writer
function octal(value, length) {
  return value.toString(8).padStart(length - 1, '0') + '\0';
}

function splitName(name) {
  if (Buffer.byteLength(name) <= 100) return { name, prefix: '' };
  for (let i = name.length - 1; i > 0; i--) {
    if (name[i] !== '/') continue;
    const prefix = name.slice(0, i);
    const rest = name.slice(i + 1);
    if (Buffer.byteLength(rest) <= 100 && Buffer.byteLength(prefix) <= 155) {
      return { name: rest, prefix };
    }
  }
  throw new Error('path too long for ustar: ' + name);
}

function tarHeader({ name, mode, size, type, mtime }) {
  const header = Buffer.alloc(512, 0);
  const { name: shortName, prefix } = splitName(name);
  header.write(shortName, 0, 100, 'utf8');
  header.write(octal(mode, 8), 100, 8, 'ascii');
  header.write(octal(0, 8), 108, 8, 'ascii');
  header.write(octal(0, 8), 116, 8, 'ascii');
  header.write(octal(size, 12), 124, 12, 'ascii');
  header.write(octal(mtime, 12), 136, 12, 'ascii');
  header.write('        ', 148, 8, 'ascii'); // checksum placeholder
  header.write(type, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  header.write('root', 265, 32, 'ascii');
  header.write('root', 297, 32, 'ascii');
  header.write(octal(0, 8), 329, 8, 'ascii');
  header.write(octal(0, 8), 337, 8, 'ascii');
  if (prefix) header.write(prefix, 345, 155, 'utf8');

  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.write(octal(checksum, 7) + ' ', 148, 8, 'ascii');
  return header;
}

function tarEntry(name, data, { mode = 0o644, type = '0' } = {}) {
  const normalized = name.startsWith('./') ? name : './' + name.replace(/^\/+/, '');
  const payload = type === '5' ? Buffer.alloc(0) : data || Buffer.alloc(0);
  const parts = [tarHeader({ name: normalized, mode, size: payload.length, type, mtime: Math.floor(Date.now() / 1000) })];
  if (payload.length) {
    parts.push(payload);
    const pad = (512 - (payload.length % 512)) % 512;
    if (pad) parts.push(Buffer.alloc(pad, 0));
  }
  return Buffer.concat(parts);
}

function buildTar(entries) {
  const chunks = entries.map(e => tarEntry(e.name, e.data, e));
  chunks.push(Buffer.alloc(1024, 0)); // two zero blocks end the archive
  return Buffer.concat(chunks);
}

// ---------------------------------------------------------------- ar writer
function arMember(name, data) {
  const header = Buffer.alloc(60, 0x20);
  header.write((name + '/').padEnd(16, ' '), 0, 16, 'ascii');
  header.write(String(Math.floor(Date.now() / 1000)).padEnd(12, ' '), 16, 12, 'ascii');
  header.write('0'.padEnd(6, ' '), 28, 6, 'ascii');
  header.write('0'.padEnd(6, ' '), 34, 6, 'ascii');
  header.write('100644'.padEnd(8, ' '), 40, 8, 'ascii');
  header.write(String(data.length).padEnd(10, ' '), 48, 10, 'ascii');
  header.write('`\n', 58, 2, 'ascii');
  const pad = data.length % 2 ? Buffer.alloc(1, 0x0a) : Buffer.alloc(0);
  return Buffer.concat([header, data, pad]);
}

function buildAr(members) {
  return Buffer.concat([
    Buffer.from('!<arch>\n', 'ascii'),
    ...members.map(m => arMember(m.name, m.data))
  ]);
}

// ------------------------------------------------------------------- staging
if (!fs.existsSync(APP_DIR)) {
  throw new Error('run electron-builder --linux first: ' + APP_DIR + ' is missing');
}

const dataEntries = [];
const controlEntries = [];
const md5Lines = [];

function addDir(target, mode = 0o755) {
  dataEntries.push({ name: target.replace(/\/?$/, '/'), type: '5', mode });
}

function addFile(target, source, mode = 0o644) {
  const data = Buffer.isBuffer(source) ? source : fs.readFileSync(source);
  dataEntries.push({ name: target, data, mode, type: '0' });
}

function walk(sourceDir, targetDir) {
  addDir(targetDir);
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const from = path.join(sourceDir, entry.name);
    const to = path.posix.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      walk(from, to);
      continue;
    }
    // Binaries, shared objects and helper executables stay executable; data
    // files (.pak, .asar, .dat, licence text) are regular 0644.
    const executable = /(^|\/)(live-psalms|chrome-sandbox|chrome_crashpad_handler)$/.test(to) || /\.(so(\.\d+)*|node)$/.test(to);
    addFile(to, from, executable ? 0o755 : 0o644);
  }
}

walk(APP_DIR, '.' + INSTALL_DIR);

addDir('./usr');
addDir('./usr/share');
addDir('./usr/share/applications');
for (const size of ['16x16', '32x32', '48x48', '64x64', '128x128', '256x256', '512x512']) {
  const icon = path.join(ICON_DIR, `${size}.png`);
  if (!fs.existsSync(icon)) continue;
  addDir('./usr/share/icons');
  addDir('./usr/share/icons/hicolor');
  addDir(`./usr/share/icons/hicolor/${size}`);
  addDir(`./usr/share/icons/hicolor/${size}/apps`);
  addFile(`./usr/share/icons/hicolor/${size}/apps/${PKG_NAME}.png`, icon);
}

const desktop = `[Desktop Entry]
Type=Application
Name=Live Psalms
Comment=Offline worship presentation and Bible study
Exec="${INSTALL_DIR}/live-psalms" --no-sandbox %U
Terminal=false
Icon=${PKG_NAME}
StartupWMClass=Live Psalms
Categories=AudioVideo;
`;
addFile(`./usr/share/applications/${PKG_NAME}.desktop`, Buffer.from(desktop, 'utf8'));

// --------------------------------------------------------------- control set
const installedKb = dataEntries
  .filter(e => e.type === '0')
  .reduce((sum, e) => sum + Math.ceil(e.data.length / 1024), 0);

const control = `Package: ${PKG_NAME}
Version: ${VERSION}
Section: video
Priority: optional
Architecture: amd64
Maintainer: Live Psalms <support@livepsalms.app>
Installed-Size: ${installedKb}
Depends: libgtk-3-0, libnotify4, libnss3, libxss1, libxtst6, xdg-utils, libatspi2.0-0, libuuid1, libsecret-1-0
Recommends: libappindicator3-1
Homepage: https://github.com/vista-chris/live-psalm
Description: Live Psalms - offline worship presentation and Bible study
 Song lyrics, scripture and media with a VideoPsalm-style three-band slide
 layout, audience/stage/LED outputs and OBS integration.
`;

controlEntries.push({ name: './control', data: Buffer.from(control, 'utf8'), mode: 0o644, type: '0' });
controlEntries.push({ name: './postinst', data: fs.readFileSync(POSTINST), mode: 0o755, type: '0' });
controlEntries.push({
  name: './postrm',
  data: Buffer.from(
    `#!/bin/sh
set -e
rm -f /usr/bin/${PKG_NAME}
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
fi
`,
    'utf8'
  ),
  mode: 0o755,
  type: '0'
});

for (const entry of dataEntries) {
  if (entry.type !== '0') continue;
  const md5 = require('crypto').createHash('md5').update(entry.data).digest('hex');
  md5Lines.push(`${md5}  ${entry.name.replace(/^\.\//, '')}`);
}
controlEntries.push({
  name: './md5sums',
  data: Buffer.from(md5Lines.join('\n') + '\n', 'utf8'),
  mode: 0o644,
  type: '0'
});

// -------------------------------------------------------------------- output
const dataTar = zlib.gzipSync(buildTar(dataEntries), { level: 9 });
const controlTar = zlib.gzipSync(buildTar(controlEntries), { level: 9 });
const deb = buildAr([
  { name: 'debian-binary', data: Buffer.from('2.0\n', 'ascii') },
  { name: 'control.tar.gz', data: controlTar },
  { name: 'data.tar.gz', data: dataTar }
]);

fs.writeFileSync(OUT, deb);
console.log('wrote', OUT, (deb.length / 1024 / 1024).toFixed(1) + ' MB');
console.log('files in data:', dataEntries.filter(e => e.type === '0').length, 'installed size:', installedKb, 'KB');
