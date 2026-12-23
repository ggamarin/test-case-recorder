// Генерирует из записи e2e.mjs автотесты Selenium и Selenide, обычные и с Page Object, и прогоняет их в Maven.
// Нужны JDK 17+, Maven, Chrome и chromedriver. Пути можно задать через CHROME и CHROMEDRIVER.
import { spawn } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serveDemo } from './server.mjs';
import { edge } from './edge.mjs';
import { toSelenium, toSelenide, javaClassName } from '../extension/lib/java.js';
import { toSeleniumPages, toSelenidePages } from '../extension/lib/pages.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const { CHROME, CHROMEDRIVER } = process.env;
const data = JSON.parse(await readFile(`${root}test-results/case.json`, 'utf8'));
const project = `${root}test-results/java`;
await rm(project, { recursive: true, force: true });
await mkdir(`${project}/src/test/resources`, { recursive: true });
await cp(`${root}tests/java/pom.xml`, `${project}/pom.xml`);
await cp(`${root}package.json`, `${project}/src/test/resources/test-file.json`);

const args = ['--headless=new', '--no-sandbox'];
const options = `
    private static org.openqa.selenium.chrome.ChromeOptions options() {
        var options = new org.openqa.selenium.chrome.ChromeOptions();
        ${CHROME ? `options.setBinary(${JSON.stringify(CHROME)});` : ''}
        options.addArguments(${args.map((a) => JSON.stringify(a)).join(', ')});
        return options;
    }
`;
const single = (build) => (c) => [{ name: `${javaClassName(c)}.java`, text: build(c) }];
const allure = (build) => (c) => build(c, { allure: true });

async function put(pkg, files) {
  const dir = `${project}/src/test/java/${pkg}`;
  await mkdir(dir, { recursive: true });
  for (const { name, text } of files) {
    const code = text.includes('new ChromeDriver()') ? text.replace('new ChromeDriver()', 'new ChromeDriver(options())').replace(/\}\n$/, `${options}}\n`) : text;
    await writeFile(`${dir}/${name}`, `package ${pkg};\n\n${code}`);
  }
}
const run = { selenium: single(toSelenium), selenide: single(toSelenide), seleniumpages: toSeleniumPages, selenidepages: allure(toSelenidePages) };
for (const [pkg, build] of Object.entries(run)) await put(pkg, build(data));
// Эти только компилируются
const compile = { ...run, selenidepages: toSelenidePages, seleniumallure: allure(toSeleniumPages), selenideallure: allure(toSelenidePages) };
for (const [pkg, build] of Object.entries(compile)) await put(`edge${pkg}`, build(edge));

const server = await serveDemo(4173);
const mvn = (cwd, env, extra) => new Promise((r) => spawn('mvn', ['-q', '-B', 'test', ...extra,
  '-Dselenide.headless=true', `-Dchromeoptions.args=--no-sandbox`,
  ...(CHROME ? [`-Dselenide.browserBinary=${CHROME}`] : []),
  ...(CHROMEDRIVER ? [`-Dwebdriver.chrome.driver=${CHROMEDRIVER}`] : [])], { cwd, stdio: 'inherit', env: { ...process.env, ...env } }).on('exit', r));
// Проект из examples проверяем тут же: памятка на него ссылается
const codes = await Promise.all([
  mvn(project, { TEST_PASSWORD: 'wrong', TEST_PASSWORD_2: 'super-secret-1' }, [`-Dtest=${Object.keys(run).map((p) => `${p}/*Test`)}`]),
  mvn(`${root}examples/project`, { TEST_PASSWORD: 'super-secret-1' }, []),
]);
const code = codes.find(Boolean) || 0;
server.close();
if (code === 0) console.log('Selenium и Selenide, обычные и с Page Object: все автотесты прошли. Проект из examples тоже');
process.exit(code);
