import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));

// Запускает браузер с расширением. Панель открывается отдельным окном, как в браузерах без боковой панели.
export async function launch(url) {
  const home = await mkdtemp(path.join(tmpdir(), 'tcr-'));
  const downloads = path.join(home, 'Downloads');
  await mkdir(downloads);
  const profile = path.join(home, 'profile');
  await mkdir(path.join(profile, 'Default'), { recursive: true });
  await writeFile(path.join(profile, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }));
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', env: { ...process.env, LC_ALL: 'C.UTF-8' }, viewport: { width: 1000, height: 900 },
    args: [`--disable-extensions-except=${root}extension`, `--load-extension=${root}extension`],
  });
  ctx.on('close', () => rm(home, { recursive: true, force: true }).catch(() => {}));
  ctx.setDefaultTimeout(5000);
  const errors = [];
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  sw.on('console', (m) => m.type() === 'error' && errors.push(`sw: ${m.text()}`));
  ctx.on('page', (p) => p.url().startsWith('chrome-extension:') && p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message}`)));
  const page = ctx.pages()[0];
  await page.goto(url);
  const opened = ctx.waitForEvent('page');
  await sw.evaluate(() => chrome.windows.create({ url: 'panel.html', type: 'popup', width: 420, height: 800 }));
  const panel = await opened;
  await panel.waitForSelector('#empty');
  // Playwright перехватывает загрузки, возвращаем обычное поведение браузера
  const cdp = await ctx.newCDPSession(panel);
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'default' });
  return { ctx, sw, page, panel, errors, downloads };
}

export async function waitFile(file) {
  for (let i = 0; i < 50; i++) {
    const text = await readFile(file, 'utf8').catch(() => null);
    if (text) return text;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`файл не появился: ${file}`);
}

// Прогоняет сгенерированный автотест Playwright
export async function runSpec(name, code, env) {
  const dir = `${root}test-results/${name}`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/${name}.spec.ts`, code.replace("'@playwright/test'", `'${require.resolve('playwright/test').replace(/js$/, 'mjs')}'`));
  await writeFile(`${dir}/playwright.config.mjs`, 'export default { respectGitIgnore: false, outputDir: "./artifacts", timeout: 30000, expect: { timeout: 3000 }, use: { actionTimeout: 3000 }, reporter: "list" };');
  const cli = path.join(path.dirname(require.resolve('playwright/package.json')), 'cli.js');
  return new Promise((r) => spawn(process.execPath, [cli, 'test', '-c', dir], { stdio: 'inherit', env: { ...process.env, ...env } }).on('exit', r));
}
