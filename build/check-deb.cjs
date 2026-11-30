// Verify the generated .deb: ar members, control fields and tar contents
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const debPath = path.join(__dirname, '..', 'dist_electron', 'LivePsalms-Ubuntu-amd64.deb');
const buf = fs.readFileSync(debPath);

// --- ar parsing
if (buf.slice(0, 8).toString('ascii') !== '!<arch>\n') throw new Error('bad ar magic');
let offset = 8;
const members = [];
while (offset < buf.length) {
  const header = buf.slice(offset, offset + 60);
  if (header.length < 60) break;
  const rawName = header.slice(0, 16).toString('ascii');
  const name = rawName.replace(/\/?\s*$/, '');
  const size = parseInt(header.slice(48, 58).toString('ascii').trim(), 10);
  const dataStart = offset + 60;
  members.push({ name, size, data: buf.slice(dataStart, dataStart + size) });
  offset = dataStart + size + (size % 2);
}
console.log('ar members:', members.map(m => `${m.name} (${(m.size / 1024 / 1024).toFixed(1)} MB)`).join(', '));

const debianBinary = members.find(m => m.name === 'debian-binary');
console.log('debian-binary:', JSON.stringify(debianBinary.data.toString('ascii')));

const tmp = path.join(process.env.TEMP || '.', 'debcheck');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

for (const name of ['control.tar.gz', 'data.tar.gz']) {
  const member = members.find(m => m.name === name);
  if (!member) throw new Error('missing member ' + name);
  const file = path.join(tmp, name);
  fs.writeFileSync(file, member.data);

  // Real tar validates header checksums and the ustar layout.
  const list = execFileSync('tar', ['-tzf', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const entries = list.split('\n').map(line => line.trim()).filter(Boolean);
  console.log(`${name}: ${entries.length} entries, first=${entries[0]}, last=${entries[entries.length - 1]}`);

  if (name === 'control.tar.gz') {
    execFileSync('tar', ['-xzf', file, '-C', tmp]);
    console.log('--- control ---');
    console.log(fs.readFileSync(path.join(tmp, 'control'), 'utf8'));
    for (const script of ['postinst', 'postrm']) {
      const mode = execFileSync('tar', ['-tvzf', file], { encoding: 'utf8' }).split('\n').find(l => l.includes(script));
      console.log(script, '->', mode);
    }
  } else {
    const verbose = execFileSync('tar', ['-tvzf', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n');
    const wanted = [
      './opt/Live Psalms/live-psalms',
      './opt/Live Psalms/resources/app.asar',
      './usr/share/applications/live-psalms.desktop',
      './usr/share/icons/hicolor/256x256/apps/live-psalms.png'
    ];
      for (const w of wanted) {
      const line = verbose.find(l => l.trim().endsWith(w));
      console.log(line ? 'ok   ' : 'MISS ', w, line ? `[${line.trim().split(/\s+/)[0]}]` : '');
    }
  }
}
