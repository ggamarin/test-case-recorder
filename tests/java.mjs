// Генерирует из записи e2e.mjs автотесты Selenium и Selenide и прогоняет их в Maven.
// Нужны JDK 17+, Maven, Chrome и chromedriver. Пути можно задать через CHROME и CHROMEDRIVER.
import { spawn } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serveDemo } from './server.mjs';
import { newCase, newCheck, newStep } from '../extension/lib/model.js';
import { toSelenium, toSelenide, javaClassName } from '../extension/lib/java.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const { CHROME, CHROMEDRIVER } = process.env;
const data = JSON.parse(await readFile(`${root}test-results/case.json`, 'utf8'));
const project = `${root}test-results/java`;
await rm(project, { recursive: true, force: true });
await mkdir(`${project}/src/test/resources`, { recursive: true });
await cp(`${root}tests/java/pom.xml`, `${project}/pom.xml`);
await cp(`${root}package.json`, `${project}/src/test/resources/test-file.json`);

// Редкие действия и «злой» текст со страницы: этот код должен хотя бы компилироваться
const evil = 'a"b\\u0022 \\user */ \n } \' ${x}';
const target = (extra) => ({ kind: 'field', type: 'text', name: evil, context: '', field: evil, locator: { by: 'css', value: `[x=${JSON.stringify(evil)}]` },
  css: `div > [x=${JSON.stringify(evil)}]`, xpath: '', shadow: null, frame: [], ...extra });
const check = (kind, extra) => newCheck({ kind, name: evil, value: evil, target: target(), ...extra });
const edge = { ...newCase(), title: evil, steps: [
  newStep({ action: 'fill', value: evil, target: target(), expected: ['message', 'text', 'value', 'checked', 'unchecked', 'dialog', 'visible', 'manual'].map((k) => check(k)) }),
  newStep({ action: 'fill', value: '7', target: target({ type: 'range', frame: ['iframe', evil] }) }),
  ...['Control+Shift+KeyK', 'Control++', 'F5', '?', '"', 'MediaPlay'].map((value) => newStep({ action: 'press', value, target: null })),
  newStep({ action: 'click', modifiers: ['Control', 'Shift'], target: target() }),
  newStep({ action: 'click', target: target() }), newStep({ action: 'upload', values: ['a.txt', evil], target: target({ type: 'file' }) }),
  newStep({ action: 'upload', values: [], target: target() }), newStep({ action: 'rightclick', target: target() }),
  newStep({ action: 'uncheck', target: target({ type: 'checkbox', locator: { by: 'css', value: 'label' } }) }),
  newStep({ action: 'select', values: [], target: target({ type: 'select-multiple' }) }),
  newStep({ action: 'reload' }), newStep({ action: 'history', url: 'http://x/' }), newStep({ action: 'manual', text: evil }),
] };

const args = ['--headless=new', '--no-sandbox'];
for (const [pkg, build] of Object.entries({ selenium: toSelenium, selenide: toSelenide })) {
  const dir = `${project}/src/test/java/${pkg}`;
  await mkdir(dir, { recursive: true });
  const options = `
    private static org.openqa.selenium.chrome.ChromeOptions options() {
        var options = new org.openqa.selenium.chrome.ChromeOptions();
        ${CHROME ? `options.setBinary(${JSON.stringify(CHROME)});` : ''}
        options.addArguments(${args.map((a) => JSON.stringify(a)).join(', ')});
        return options;
    }
`;
  let code = `package ${pkg};\n\n${build(data)}`;
  if (pkg === 'selenium') code = code.replace('new ChromeDriver()', 'new ChromeDriver(options())').replace(/\}\n$/, `${options}}\n`);
  await writeFile(`${dir}/${javaClassName(data)}.java`, code);
}

for (const [pkg, build] of Object.entries({ edgeselenium: toSelenium, edgeselenide: toSelenide })) {
  await mkdir(`${project}/src/test/java/${pkg}`, { recursive: true });
  await writeFile(`${project}/src/test/java/${pkg}/${javaClassName(edge)}.java`, `package ${pkg};\n\n${build(edge)}`);
}

const server = await serveDemo(4173);
const code = await new Promise((r) => spawn('mvn', ['-q', '-B', 'test', '-Dtest=selenium/*Test,selenide/*Test',
  '-Dselenide.headless=true', `-Dchromeoptions.args=--no-sandbox`,
  ...(CHROME ? [`-Dselenide.browserBinary=${CHROME}`] : []),
  ...(CHROMEDRIVER ? [`-Dwebdriver.chrome.driver=${CHROMEDRIVER}`] : [])], {
  cwd: project, stdio: 'inherit', env: { ...process.env, TEST_PASSWORD: 'wrong', TEST_PASSWORD_2: 'super-secret-1' },
}).on('exit', r));
server.close();
if (code === 0) console.log('Selenium и Selenide: оба автотеста прошли');
process.exit(code);
