// Собирает dist/: архивы для Chromium-браузеров и для Firefox.
import { cp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = `${root}dist`;
await rm(dist, { recursive: true, force: true });
await mkdir(dist);
await cp(`${root}extension`, `${dist}/chrome`, { recursive: true });
await cp(`${root}extension`, `${dist}/firefox`, { recursive: true });

const m = JSON.parse(await readFile(`${root}extension/manifest.json`, 'utf8'));
delete m.minimum_chrome_version;
delete m.side_panel;
m.permissions = m.permissions.filter((p) => p !== 'sidePanel');
m.background = { scripts: ['background.js'], type: 'module' };
m.sidebar_action = { default_panel: 'panel.html', default_title: m.name, default_icon: m.icons, open_at_install: false };
m.browser_specific_settings = {
  gecko: { id: 'test-case-recorder@example.org', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } },
};
await writeFile(`${dist}/firefox/manifest.json`, JSON.stringify(m, null, 2));

for (const b of ['chrome', 'firefox']) await cp(`${root}LICENSE`, `${dist}/${b}/LICENSE`);
for (const b of ['chrome', 'firefox']) execFileSync('zip', ['-qr', `../test-case-recorder-${b}.zip`, '.'], { cwd: `${dist}/${b}` });
console.log('Готово: dist/');
