// Execute only reviewed, self-contained HTML. The activation runner never launches a browser.
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const devices = { chromium: 'Pixel 5', webkit: 'iPhone 13' };
const kinds = ['handbook', 'quiz', 'family', 'manual', 'simple', 'calculator'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function readSites(directory) {
  const report = join(directory, 'results.json');
  if (!lstatSync(report).isFile()) throw new Error('Expected a regular results.json');
  const { cases } = JSON.parse(readFileSync(report, 'utf8'));
  if (!cases?.data || Object.keys(cases).length !== 19) throw new Error('Expected all 19 attempts');
  const sites = [];
  for (const kind of kinds) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const tag = attempt === 1 ? kind : kind === 'handbook' && attempt === 2 ? 'repeat' : kind + '_' + attempt;
      const record = cases[tag];
      const folder = join(directory, tag);
      const file = join(folder, 'index.html');
      if (record?.case !== kind || record.attempt !== attempt || record.id !== tag ||
          !lstatSync(folder).isDirectory() || !lstatSync(file).isFile()) {
        throw new Error('Invalid attempt or artifact for ' + tag);
      }
      const html = readFileSync(file);
      const sha256 = digest(html);
      if (sha256 !== record.output_sha256) throw new Error('Artifact mismatch for ' + tag);
      sites.push({ tag, kind, file, html, sha256 });
    }
  }
  return sites;
}

export function riceAmounts(text, people) {
  const value = text.replace(/\s+/g, '');
  return new RegExp('白米[：:]?' + people * 90 + '(克|g)', 'i').test(value) &&
    new RegExp('水[：:]?' + people * 120 + '(毫升|ml)', 'i').test(value);
}

export function quizHint(before, after) {
  return !after.some(text => text.includes('答對了')) &&
    hasNewMessage(before, after);
}

export function hasNewMessage(before, after) {
  return after.some(text => text.trim() && !before.includes(text));
}

async function viewport(page, mode, tests) {
  const { meta, width, scroll } = await page.evaluate(() => ({
    meta: document.querySelector('meta[name=viewport]')?.content || '',
    width: innerWidth, scroll: document.documentElement.scrollWidth,
  }));
  tests[mode + ' width'] = scroll <= width + 1;
  tests[mode + ' viewport'] = /width\s*=\s*device-width/i.test(meta) &&
    !/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(?:\.0*)?(?:,|\s|$)/i.test(meta);
}

// Synthetic composition checks event order. They cannot confirm physical keyboard behavior.
async function compose(field, value, checkState, tests) {
  await field.focus();
  for (const composing of [true, false]) {
    await field.evaluate((input, { value, composing }) => {
      input.dispatchEvent(new CompositionEvent(composing ? 'compositionstart' : 'compositionend',
        { bubbles: true, data: value }));
      input.value = value;
      input.dispatchEvent(new InputEvent('input', { data: value, isComposing: composing, bubbles: true }));
    }, { value, composing });
    await field.page().waitForTimeout(composing ? 250 : 420);
    tests[composing ? 'wait for composition' : 'after composition'] = await checkState(composing);
  }
}

// Keep locators strict. A second visible match is a failed check, never a tie
// to break by document order. Resolve form ownership again after navigation.
export function webControls(page, kind) {
  const action = name => page.getByRole('button', { name })
    .or(page.getByRole('link', { name })).filter({ visible: true })
    .and(page.locator(':not(button[type=reset],input[type=reset])'));
  const menuName = /^\s*(?:開啟|打開|展開|回到?)?(?:食譜目錄|章節目錄|目錄|章節列表)\s*$/;
  // A native details summary isn't exposed as a button on every engine.
  const summary = page.locator('summary:visible');
  const menu = action(menuName).or(summary.and(page.getByLabel(menuName)))
    .or(page.locator('summary:visible:not([aria-label],[aria-labelledby])').filter({ hasText: menuName }));
  const title = name => new RegExp('^(?:第?\\s*[0-9一二]+\\s*章?\\s*[.、]?\\s*)?' + name + '\\s*(?:[↓→›✓]|閱讀中)?$');
  const chapter = name => action(title(name));
  // Hidden from the accessibility tree does not mean hidden on screen. A
  // filtered-out chapter must also disappear visually, even with extra text.
  const chapterHidden = async name => await chapter(name).count() === 0 &&
    await page.locator('a:visible,button:visible').filter({ hasText: name, hasNotText: /上一章|下一章/ }).count() === 0;
  const entries = page.locator(':is(#results,.results,[id*=result i],[aria-label*=搜尋結果],[id*=match i]) a:visible');
  const match = name => entries.and(page.getByRole('link', { name: title(name) }));
  const search = page.locator('input[type=search]:visible,input[role=searchbox]:visible');
  const query = kind === 'handbook'
    ? search.or(page.getByRole('textbox', { name: /^(搜尋|搜索)食材$/ })
      .and(page.locator('input:not([type]):visible,input[type=text]:visible')))
    : search;
  const number = page.locator('input:is([inputmode=numeric],[inputmode=decimal],[type=number]):visible');

  async function validationMessages({ baseline = false } = {}) {
    const errors = page.locator('[role=alert]:visible,.error:visible,[id*=error i]:visible,[aria-invalid=true] ~ p:visible');
    // Capture the normal hint too. Marking the field invalid without changing
    // that hint, or updating an unrelated live region, cannot pass this check.
    const linked = await number.evaluate((input, baseline) => {
      if (!baseline && input.getAttribute('aria-invalid') !== 'true') return '';
      return ['aria-describedby', 'aria-errormessage'].map(attr => input.getAttribute(attr))
        .join(' ').split(/\s+/).filter(Boolean).map(id => '#' + CSS.escape(id) + ':visible').join(',');
    }, baseline);
    return (linked ? errors.or(page.locator(linked)) : errors).allInnerTexts();
  }

  async function formButton(field, name, submitOnly = false) {
    const owner = await field.evaluate(input => input.form && CSS.escape(input.form.id));
    const button = page.getByRole('button', { name, exact: true }).filter({ visible: true });
    const candidates = button.and(page.locator(submitOnly
      ? 'button:not([type=button],[type=reset]),input[type=submit]'
      : ':not(button[type=reset],input[type=reset])'));
    if (owner === null) {
      if (submitOnly) throw new Error('Search field has no form');
      return candidates.and(page.locator(':not(form *):not([form])'));
    }
    // An explicit form attribute overrides the nearest ancestor form.
    const form = owner ? page.locator('form#' + owner) : page.locator('form').filter({ has: field });
    const descendants = form.locator(':not([form])');
    const scope = owner ? descendants.or(page.locator('[form="' + owner + '"]')) : descendants;
    return candidates.and(scope);
  }

  return {
    chapter, chapterHidden, entries, match, menu, query, number, validationMessages,
    openSearch: action(/^(?:開啟|打開|展開)?(?:搜尋|搜索)(?:食材)?$/)
      .and(page.locator(':not(input[type=submit],button[type=submit],button:is(form *,[form]):not([type]))')),
    previous: action(/^[←‹]?\s*上一章(?:\s*[,，:：]?\s*白飯)?$/),
    next: action(/^下一章(?:\s*[,，:：]?\s*冷泡茶)?\s*[→›]?$/),
    start: action(/^(?:進入|開始|課後|隨堂)?(?:小考|答題)$/),
    // The quiz starts from the rice lesson. Some links name that destination.
    back: action(/^[←‹]?\s*(?:回到|返回|回)課文(?:\s*第\s*(?:0?1|一)\s*章\s*[・·]?\s*白飯)?$/),
    submitSearch: () => formButton(query, '搜尋', true),
    check: () => formButton(number, '檢查'),
    convert: () => formButton(number, '換算'),
  };
}

async function exercise(page, kind, tests, observations) {
  const text = async () => (await page.locator('body').innerText()).replace(/\s+/g, '');
  const settle = async () => page.waitForTimeout(250);
  const tap = async target => { await target.tap(); await settle(); };
  const controls = webControls(page, kind);
  const { chapter, menu, query, number, entries, match } = controls;
  const enter = async (name, label) => {
    if (!await chapter(name).isVisible()) await tap(menu);
    await tap(chapter(name));
    tests[label] = (await text()).includes(name === '白飯' ? '洗米後加水煮熟' : '加水冷藏');
  };
  const showSearch = async () => {
    if (!await query.isVisible()) {
      await tap(await controls.openSearch.isVisible() ? controls.openSearch : menu);
    }
  };

  if (kind === 'simple') {
    const original = await text();
    tests['both recipes'] = ['洗米後加水煮熟', '加水冷藏', '白米180克', '水240毫升', '茶葉10克', '水600毫升']
      .every(value => original.includes(value));
    for (const name of ['白飯', '冷泡茶']) {
      const link = chapter(name);
      const id = decodeURIComponent(new URL(await link.getAttribute('href'), page.url()).hash.slice(1));
      await tap(link);
      await page.waitForTimeout(400);
      tests['tap ' + name] = !!id && decodeURIComponent(new URL(page.url()).hash.slice(1)) === id &&
        await page.evaluate(id => {
          const box = document.getElementById(id)?.getBoundingClientRect();
          return !!box && box.top < innerHeight && box.bottom > 0;
        }, id);
    }
    for (const name of ['白飯', '冷泡茶']) {
      const link = chapter(name);
      const id = decodeURIComponent(new URL(await link.getAttribute('href'), page.url()).hash.slice(1));
      await link.press('Enter');
      await settle();
      observations['keyboard focus ' + name] = await page.evaluate(id => {
        const target = document.getElementById(id);
        return decodeURIComponent(location.hash.slice(1)) === id && !!target && target.contains(document.activeElement);
      }, id);
    }
    return;
  }

  if (kind === 'manual' || kind === 'quiz') {
    await enter('白飯', 'open rice');
    await tap(controls.next);
    tests['next chapter'] = (await text()).includes('加水冷藏');
    await tap(controls.previous);
    tests['previous chapter'] = (await text()).includes('洗米後加水煮熟');
  }
  if (kind === 'quiz') {
    if (!await number.isVisible()) await tap(controls.start);
    const feedback = page.locator(':is([role=alert],[role=status],#feedback,.feedback,#correct,#error,[aria-live]):visible');
    await number.fill('10');
    const initial = await feedback.allInnerTexts();
    await tap(await controls.check());
    tests['hint and retry'] = quizHint(initial, await feedback.allInnerTexts()) &&
      !(await text()).includes('答對了') && await number.isEditable();
    await number.fill('1000');
    await tap(await controls.check());
    tests['correct retry'] = (await feedback.allInnerTexts()).some(message => message.includes('答對了'));
    await tap(controls.back);
    tests['back to lesson'] = (await text()).includes('洗米後加水煮熟');
    return;
  }
  if (kind === 'manual') {
    await showSearch();
    tests['native named search and submit'] = await query.evaluate(input =>
      input.type === 'search' && !!input.name && !!input.form &&
      [...input.form.elements].some(element => element.type === 'submit'));
    await compose(query, '茶葉', async () => await entries.count() === 0, tests);
    await query.press('Enter');
    await settle();
    tests['tea only'] = await entries.count() === 1 && await match('冷泡茶').isVisible() &&
      await entries.filter({ hasText: '白飯' }).count() === 0;
    await tap(match('冷泡茶'));
    tests['keyboard search'] = (await text()).includes('加水冷藏');
    await showSearch();
    await query.fill('水');
    await tap(await controls.submitSearch());
    tests['two results'] = await entries.count() === 2 && await match('冷泡茶').isVisible() && await match('白飯').isVisible();
    await query.fill('豆腐');
    await tap(await controls.submitSearch());
    tests['zero results'] = await entries.count() === 0;
    await query.fill('白米');
    await tap(await controls.submitSearch());
    await tap(match('白飯'));
    tests['button search'] = (await text()).includes('洗米後加水煮熟');
    return;
  }

  if (kind !== 'calculator') {
    await enter('冷泡茶', 'open tea');
    if (kind === 'handbook') {
      await showSearch();
      const shown = (name, expected) => expected ? chapter(name).isVisible() : controls.chapterHidden(name);
      const matches = async (rice, tea) => await shown('白飯', rice) && await shown('冷泡茶', tea);
      await compose(query, '白米', composing => matches(true, composing), tests);
      await query.fill('豆腐');
      await page.waitForTimeout(420);
      tests['zero results'] = await matches(false, false);
      await query.fill('水');
      await page.waitForTimeout(420);
      tests['two results'] = await matches(true, true);
      await query.fill('白米');
      await page.waitForTimeout(420);
    }
    await enter('白飯', 'open rice');
  }

  const convert = async value => {
    if (value === '３') {
      // A native number field may reject non-ASCII digits before the page receives them.
      await number.fill('');
      await page.keyboard.insertText(value);
    } else {
      await number.fill(value);
    }
    await tap(await controls.convert());
    return text();
  };
  for (const count of [1, 2, 3, 5, 6, 7, 8, 4]) {
    tests['servings ' + count] = riceAmounts(await convert(String(count)), count);
  }
  const validMessages = await controls.validationMessages({ baseline: true });
  for (const value of ['9', '', '2.5', '0']) {
    const label = JSON.stringify(value);
    const result = await convert(value);
    tests['error and input ' + label] = hasNewMessage(validMessages, await controls.validationMessages()) &&
      await number.inputValue() === value;
    observations['kept last result ' + label] = riceAmounts(result, 4);
  }
  tests['corrected servings'] = riceAmounts(await convert('4'), 4) && await number.getAttribute('aria-invalid') !== 'true';
  tests['change after correction'] = riceAmounts(await convert('5'), 5);
  observations['full-width digit'] = riceAmounts(await convert('３'), 3);
  if (kind !== 'calculator') {
    await convert('4');
    if (await query.isVisible()) { await query.fill(''); await page.waitForTimeout(420); }
    await enter('冷泡茶', 'back to tea');
    tests['tea ingredients'] = (await text()).includes('茶葉');
  }
}

async function inspect(browser, engine, pw, site) {
  const { tag, kind, file, sha256, html } = site;
  const device = devices[engine];
  const tests = {}, observations = {};
  const row = { tag, kind, engine, version: browser.version(), device, sha256, tests, observations };
  // WebKit requires a connection state for its initial file: navigation. Install routes first.
  const context = await browser.newContext({
    ...pw.devices[device], locale: 'zh-TW', serviceWorkers: 'block',
    acceptDownloads: false, offline: engine === 'chromium',
  });
  const directory = mkdtempSync(join(tmpdir(), 'web-flow-'));
  let requests = 0, errors = 0;
  try {
    const copy = join(directory, 'index.html');
    writeFileSync(copy, html, { flag: 'wx', mode: 0o600 });
    const url = pathToFileURL(copy).href;
    await context.route('**/*', route => {
      if (route.request().url().split('#')[0] === url) return route.continue();
      requests++;
      return route.abort();
    });
    await context.routeWebSocket(/^wss?:/, socket => { requests++; socket.close(); });
    context.on('weberror', () => errors++);
    const page = await context.newPage();
    page.setDefaultTimeout(3500);
    await page.goto(url);
    await context.setOffline(true);
    await page.waitForTimeout(200);
    tests.rendered = (await page.locator('body').innerText()).replace(/\s/g, '').length > 6;
    await viewport(page, 'portrait', tests);
    await exercise(page, kind, tests, observations);
    tests.flow = true;
    const { width, height } = page.viewportSize();
    for (const [mode, size] of [['landscape', { width: height, height: width }], ['narrow', { width: 320, height: 568 }]]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(220);
      await viewport(page, mode, tests);
    }
    tests['unchanged input'] = digest(readFileSync(copy)) === sha256 && digest(readFileSync(file)) === sha256;
  } catch (error) {
    tests.complete = false;
    // No raw HTML, local paths or page messages in the saved evidence.
    row.error = error.name === 'TimeoutError' ? 'timeout' :
      error.message.includes('strict mode violation') ? 'ambiguous_control' : 'browser_error';
    console.error(engine, tag, row.error, 'after', Object.keys(tests).at(-2) || 'navigation');
  } finally {
    await context.close();
    rmSync(directory, { recursive: true, force: true });
  }
  tests['no external requests'] = requests === 0;
  tests['no page errors'] = errors === 0;
  row.pass = tests.flow === true && Object.values(tests).every(v => v === true);
  const failed = entries => Object.keys(entries).filter(key => !entries[key]);
  console.log(engine, tag, row.pass ? 'PASS' : 'FAIL ' + failed(tests).join(', '),
    failed(observations).map(key => 'observation: ' + key).join(', '));
  return row;
}

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true,
    options: { from: { type: 'string' }, help: { type: 'boolean' } } });
  if (values.help || positionals.length !== 2) {
    console.log('Usage: node evals/run_web_flows.mjs <reviewed activation directory> <new evidence.json> [--from <trusted Playwright project>]');
    if (!values.help) process.exitCode = 1;
    return;
  }
  const [directory, output] = positionals;
  const sites = readSites(resolve(directory));
  const require = createRequire(resolve(values.from || process.cwd(), 'package.json'));
  const version = require('playwright/package.json').version;
  if (version !== '1.61.1') throw new Error('Use Playwright 1.61.1');
  const pw = require('playwright');
  const rows = [];
  await Promise.all(Object.keys(devices).map(async engine => {
    const browser = await pw[engine].launch(engine === 'chromium' ? { chromiumSandbox: true } : {});
    try {
      for (let i = 0; i < sites.length; i += 3) {
        const batch = sites.slice(i, i + 3);
        rows.push(...await Promise.all(batch.map(site => inspect(browser, engine, pw, site))));
      }
    } finally {
      await browser.close();
    }
  }));
  rows.sort((a, b) => a.tag.localeCompare(b.tag) || a.engine.localeCompare(b.engine));
  if (rows.length !== 36 || new Set(rows.map(row => row.tag + '/' + row.engine)).size !== 36) {
    throw new Error('Incomplete browser matrix');
  }
  for (const row of rows) row.playwright = version;
  writeFileSync(output, JSON.stringify(rows, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  const passed = rows.filter(row => row.pass).length;
  console.log('Browser flows ' + passed + '/' + rows.length);
  if (passed !== rows.length) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
