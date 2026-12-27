#!/usr/bin/env node
// Optional maintenance suite. All requests and user data stay in a disposable browser context.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';

const fixture = new URL('../assets/mobile-flow.html', import.meta.url).href;
const usage = 'Run node <skill>/scripts/check-mobile.mjs from a directory with playwright or @playwright/test and matching Chromium and WebKit binaries. This tests only the bundled mobile examples.';
if (process.argv.length > 2) {
  console.log(usage);
  process.exit(process.argv.length === 3 && process.argv[2] === '--help' ? 0 : 2);
}
const require = createRequire(resolve('package.json'));
let playwright;
for (const name of ['playwright', '@playwright/test']) {
  try { require.resolve(name); } catch { continue; }
  playwright = require(name);
  break;
}
if (!playwright) {
  console.error(usage);
  process.exit(2);
}
const guide = await readFile(new URL('../references/mobile-forms-and-input.md', import.meta.url), 'utf8');
const liveSearch = guide.match(/```js\n(function bindLiveSearch[\s\S]*?)\n```/);
assert.ok(liveSearch, 'Missing live search example in mobile-forms-and-input.md');

// Drive the read and write promises independently of wall-clock speed or network access.
function installMock() {
  window.calls = [];
  const queue = (action, value) => new Promise((resolve, reject) => {
    window.calls.push({ action, value, resolve, reject });
  });
  window.demoApi = { search: term => queue('search', term), save: title => queue('save', title) };
}

async function respond(page, index, value, status = 200) {
  await page.evaluate(async ({ index, value, status }) => {
    const call = window.calls[index];
    if (status === 0) call.reject(new TypeError('Lost response'));
    else {
      const response = new Response(JSON.stringify(value), { status });
      // Wait until the consumer finishes parsing, even for an obsolete success.
      const parsed = response.json();
      call.resolve({ ok: response.ok, json: () => parsed });
      await parsed;
    }
  }, { index, value, status });
}

for (const [engine, device] of [['chromium', 'Pixel 5'], ['webkit', 'iPhone 13']]) {
  describe(engine + ' / ' + device + ' emulation', () => {
    let browser;
    before(async () => {
      browser = await playwright[engine].launch();
      console.log(engine, browser.version());
    });
    after(async () => browser?.close());

    async function open(t, controlled = true) {
      const context = await browser.newContext({ ...playwright.devices[device], locale: 'zh-TW' });
      t.after(() => context.close());
      await context.route(/^https?:/, route => route.abort());
      if (controlled) await context.addInitScript(installMock);
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      t.after(() => assert.deepEqual(errors, []));
      await page.goto(fixture);
      const field = page.getByLabel('書名關鍵字', { exact: true });
      const find = async term => {
        await field.fill(term);
        await page.getByRole('button', { name: '查詢', exact: true }).tap();
      };
      return { page, field, find, save: page.getByRole('button', { name: '加入書單', exact: true }) };
    }

    it('applies responsive design tokens to the book title and search controls', async t => {
      const { page } = await open(t, false);
      for (const [width, columns, margin, title] of [
        [639, 4, 16, 32], [640, 8, 24, 36], [1023, 8, 24, 36], [1024, 12, 32, 40],
      ]) {
        await page.setViewportSize({ width, height: 900 });
        const layout = await page.evaluate(() => {
          const root = getComputedStyle(document.documentElement);
          const token = name => root.getPropertyValue(name).trim();
          return {
            breakpoints: [token('--breakpoint-tablet'), token('--breakpoint-desktop')],
            columns: token('--grid-columns'), margin: token('--grid-margin'),
            title: getComputedStyle(document.querySelector('h1')).fontSize,
            control: token('--size-control'),
            heights: ['#query', '#search'].map(selector => document.querySelector(selector).getBoundingClientRect().height),
            scroll: document.documentElement.scrollWidth,
          };
        });
        assert.deepEqual(layout.breakpoints, ['640px', '1024px']);
        assert.equal(layout.columns, String(columns));
        assert.equal(layout.margin, margin + 'px');
        assert.equal(layout.title, title + 'px');
        assert.equal(layout.control, '48px');
        assert.ok(layout.heights.every(height => height >= 48), 'Small controls at ' + width + 'px');
        assert.ok(layout.scroll <= width + 1, 'Horizontal overflow at ' + width + 'px');
      }
      // A literal height equal to the default would miss a project override.
      await page.addStyleTag({ content: ':root { --size-control: 60px }' });
      for (const selector of ['#query', '#search']) {
        assert.ok((await page.locator(selector).boundingBox()).height >= 60, 'Ignored token on ' + selector);
      }
    });

    it('uses touch in the standalone fixture and keeps the task usable after resizing', async t => {
      const { page, find, save } = await open(t, false);
      // WebKit can deliver touch events while reporting zero maxTouchPoints.
      assert.ok(await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
      await page.locator('#search').evaluate(button => {
        button.addEventListener('pointerdown', e => { window.inputType = e.pointerType; }, { once: true });
      });
      await find('海');
      assert.equal(await page.evaluate(() => window.inputType), 'touch');
      await page.getByText('海邊日記', { exact: true }).waitFor();
      const fill = button => button.evaluate(el => getComputedStyle(el).backgroundColor);
      assert.notEqual(await fill(page.locator('#search')), await fill(save), 'The next action should stand out');
      const { width, height } = page.viewportSize();
      for (const size of [{ width, height }, { width: height, height: width }, { width: 320, height: 640 }]) {
        await page.setViewportSize(size);
        const layout = await page.evaluate(() => ({
          width: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth,
        }));
        assert.ok(Math.abs(layout.width - size.width) <= 1, `Expected ${size.width}px mobile layout, got ${layout.width}px`);
        assert.ok(layout.scroll <= size.width + 1, `Horizontal overflow at ${size.width}px`);
        assert.ok(await save.isVisible());
      }
      await save.tap();
      await page.getByText('已加入《海邊日記》。').waitFor();
    });

    it('suppresses submit during synthetic composition and accepts a committed query', async t => {
      const { page, field } = await open(t);
      await field.fill('山');
      await field.evaluate(input => {
        input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        input.form.requestSubmit();
        input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '山' }));
      });
      assert.equal(await page.evaluate(() => calls.length), 0);
      await field.press('Enter');
      assert.deepEqual(await page.evaluate(() => calls.map(call => call.value)), ['山']);
      await respond(page, 0, null);
      await page.getByText('查無書籍。').waitFor();
    });

    it('publishes a committed live search once and detaches the documented listeners', async t => {
      const { page, field } = await open(t);
      await page.addScriptTag({ content: liveSearch[1] });
      const queries = await field.evaluate(input => {
        const seen = [];
        const stop = window.bindLiveSearch(input, text => seen.push(text));
        const change = (text, isComposing = false) => {
          input.value = text;
          input.dispatchEvent(new InputEvent('input', { isComposing }));
        };
        input.dispatchEvent(new CompositionEvent('compositionstart'));
        change('ㄍ', true);
        input.value = '高雄';
        input.dispatchEvent(new CompositionEvent('compositionend'));
        change('高雄');
        input.dispatchEvent(new CompositionEvent('compositionstart'));
        change('高雄ㄕ', true);
        input.value = '高雄';
        input.dispatchEvent(new CompositionEvent('compositionend'));
        change('');
        stop();
        change('台北');
        return seen;
      });
      assert.deepEqual(queries, ['高雄', '']);
    });

    it('retains input on 503 and recovers on explicit retry', async t => {
      const { page, field, find } = await open(t);
      await find('山');
      await page.getByText('查詢中…').waitFor();
      await respond(page, 0, null, 503);
      await page.getByText('查詢失敗，請再試一次。').waitFor();
      assert.equal(await field.inputValue(), '山');
      await page.getByRole('button', { name: '重試', exact: true }).tap();
      assert.equal(await page.evaluate(() => calls[1].value), '山');
      await respond(page, 1, '山中小路');
      await page.getByText('山中小路', { exact: true }).waitFor();
    });

    it('ignores late results and stale errors, including after clearing the input', async t => {
      const { page, field, find, save } = await open(t);
      await find('海');
      await find('山');
      await respond(page, 1, '山中小路');
      await respond(page, 0, '海邊日記');
      assert.equal(await page.locator('#result').innerText(), '山中小路');
      await find('海');
      await field.fill('');
      await respond(page, 2, null, 503);
      assert.equal(await page.locator('#result').innerText(), '請輸入關鍵字。');
      assert.equal(await save.isVisible(), false);
    });

    it('guards a repeated tap and prevents replay after a lost write response', async t => {
      const { page, find, save } = await open(t);
      await find('海');
      await respond(page, 0, '海邊日記');
      await save.tap();
      assert.ok(await save.isDisabled());
      const box = await save.boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await respond(page, 1, null, 0);
      await page.getByText('無法確認是否已加入', { exact: false }).waitFor();
      await find('海');
      await respond(page, 2, '海邊日記');
      assert.equal(await save.isVisible(), false);
      assert.deepEqual(await page.evaluate(() => calls.filter(c => c.action === 'save').map(c => c.value)), ['海邊日記']);
    });
  });
}
