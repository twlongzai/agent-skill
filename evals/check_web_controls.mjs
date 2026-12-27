// Run with the same trusted Playwright installation as run_web_flows.mjs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { parseArgs } from 'node:util';
import { hasNewMessage, webControls } from './run_web_flows.mjs';

const { values } = parseArgs({ options: { from: { type: 'string' } } });
const require = createRequire(resolve(values.from || process.cwd(), 'package.json'));
assert.equal(require('playwright/package.json').version, '1.61.1');
const pw = require('playwright');

for (const [engine, device] of [['chromium', 'Pixel 5'], ['webkit', 'iPhone 13']]) {
  describe(engine, () => {
    let browser, page;
    before(async () => {
      browser = await pw[engine].launch(engine === 'chromium' ? { chromiumSandbox: true } : {});
      page = await browser.newPage({ ...pw.devices[device], offline: true, serviceWorkers: 'block' });
      page.setDefaultTimeout(2500);
    });
    after(async () => browser?.close());

    async function render(html, kind = 'manual') {
      await page.setContent('<meta name="viewport" content="width=device-width">' + html);
      await page.evaluate(() => {
        window.clicks = [];
        document.onclick = event => window.clicks.push(event.target.id);
        document.onsubmit = event => event.preventDefault();
      });
      return webControls(page, kind);
    }

    const clicks = () => page.evaluate(() => window.clicks);

    it('submits the unchanged value even when typing reveals a clear button first', async () => {
      const controls = await render(`
        <form><button>搜尋</button></form>
        <form>
          <input type="search" name="q" oninput="this.nextElementSibling.hidden = !this.value">
          <button type="button" aria-label="清除搜尋" hidden onclick="this.form.reset()">×</button>
          <button type="reset">搜尋</button>
          <button type="button">搜尋</button>
          <button id="send">搜尋</button>
        </form>`);
      await controls.query.fill('水');
      await (await controls.submitSearch()).tap();
      assert.deepEqual(await clicks(), ['send']);
      assert.equal(await controls.query.inputValue(), '水');
    });

    it('respects explicit form ownership and the accessible name of an input submitter', async () => {
      const controls = await render(`
        <form id="other"></form>
        <form id="recipes">
          <input type="search" name="q">
          <button form="other">搜尋</button>
          <button aria-label="清除搜尋">搜尋</button>
          <button hidden>搜尋</button>
        </form>
        <input id="send" type="submit" value="搜尋" form="recipes">`);
      await (await controls.submitSearch()).tap();
      assert.deepEqual(await clicks(), ['send']);
    });

    it('never guesses between duplicate submitters or substitutes a non-submit button', async () => {
      const controls = await render(`
        <form><input type="search" name="q"><button type="button">搜尋</button>
          <button type="submit">搜尋</button><button type="submit">搜尋</button></form>`);
      const submit = await controls.submitSearch();
      await assert.rejects(submit.tap(), /strict mode violation/);
      await page.locator('button[type=submit]').evaluateAll(nodes => nodes.forEach(node => node.remove()));
      assert.equal(await submit.count(), 0);
      assert.deepEqual(await clicks(), []);
    });

    it('opens the intended menu and search, ignoring unrelated summaries, close and submit controls', async () => {
      const controls = await render(`
        <details><summary>使用說明</summary></details>
        <button>關閉目錄</button><details><summary id="menu">
          目錄
        </summary></details>
        <button>清除搜尋</button><form><button>搜尋</button></form>
        <button id="open" aria-label="開啟搜尋">⌕</button>`);
      await controls.menu.tap();
      await controls.openSearch.tap();
      assert.deepEqual(await clicks(), ['menu', 'open']);
      await page.setContent('<details><summary aria-label="目錄">☰</summary></details>');
      assert.equal(await controls.menu.count(), 1);
    });

    it('distinguishes chapters, paging and result links with similar titles', async () => {
      const controls = await render(`
        <button>刪除白飯</button><a href="#a" id="prev">上一章 白飯</a>
        <a href="#b" id="next">下一章 冷泡茶</a><button id="rice">第 01 章 白飯 閱讀中</button>
        <nav id="results"><a href="#c">冷泡茶的做法</a><a href="#b" id="tea">02 冷泡茶 ↓</a></nav>`);
      await controls.chapter('白飯').tap();
      await controls.next.tap();
      await controls.previous.tap();
      await controls.match('冷泡茶').tap();
      assert.deepEqual(await clicks(), ['rice', 'next', 'prev', 'tea']);
    });

    it('accepts punctuation in pager labels but rejects a different destination', async () => {
      const controls = await render(`
        <a href="#other" aria-label="下一章，白飯">下一章</a>
        <a href="#other" aria-label="上一章，冷泡茶">上一章</a>
        <a href="#tea" id="next" aria-label="下一章，冷泡茶">下一章</a>
        <a href="#rice" id="prev" aria-label="上一章，白飯">上一章</a>`);
      await controls.next.tap();
      await controls.previous.tap();
      assert.deepEqual(await clicks(), ['next', 'prev']);
    });

    it('ignores lookalikes in quiz navigation and checks only the form with the answer', async () => {
      const controls = await render(`
        <button>小考紀錄</button><button id="start">進入小考</button>
        <form><button>檢查</button></form>
        <form><input inputmode="numeric"><button>檢查紀錄</button><button id="check">檢查</button></form>
        <button>取消返回課文</button><button id="back">← 回到課文</button>`, 'quiz');
      await controls.start.tap();
      await (await controls.check()).tap();
      await controls.back.tap();
      assert.deepEqual(await clicks(), ['start', 'check', 'back']);
    });

    it('returns to the source lesson when the quiz link includes its chapter title', async () => {
      for (const title of ['第 1 章・白飯', '第 1 章 · 白飯']) {
        const controls = await render(`
          <a href="#tea">回到課文 第 2 章・冷泡茶</a>
          <a href="#other">回到課文 第 1 章・白飯的做法</a>
          <a href="#rice" id="back"><span>回到課文</span> <span>${title}</span></a>`, 'quiz');
        await controls.back.tap();
        assert.equal(await page.evaluate(() => location.hash), '#rice');
        assert.equal(await controls.back.getAttribute('id'), 'back');
      }
    });

    it('requires a changed, visible hint linked to the invalid input', async () => {
      const controls = await render(`
        <span id="hint" aria-live="polite">1 到 8 人</span>
        <input inputmode="numeric" aria-describedby="hint">
        <output aria-live="polite">2 人份</output>`, 'calculator');
      const before = await controls.validationMessages({ baseline: true });
      const changed = async () => hasNewMessage(before, await controls.validationMessages());
      await page.locator('output').evaluate(node => { node.textContent = '4 人份'; });
      await controls.number.evaluate(input => input.setAttribute('aria-invalid', 'true'));
      assert.equal(await changed(), false);
      const hint = page.locator('#hint');
      await hint.evaluate(node => { node.textContent = '請輸入 1 到 8 的整數'; });
      assert.equal(await changed(), true);
      await hint.evaluate(node => { node.hidden = true; });
      assert.equal(await changed(), false);
      await hint.evaluate(node => { node.hidden = false; });
      await controls.number.evaluate(input => input.removeAttribute('aria-invalid'));
      assert.equal(await changed(), false);
    });

    it('supports standalone conversion without touching a different form or reset control', async () => {
      const controls = await render(`
        <form><button>換算</button></form><input type="number">
        <button>重新換算</button><button type="reset">換算</button>
        <div role="button" tabindex="0" id="convert">換算</div>`, 'calculator');
      await (await controls.convert()).tap();
      assert.deepEqual(await clicks(), ['convert']);
    });

    it('accepts a labeled live filter only for the handbook and checks actual visibility', async () => {
      const controls = await render(`
        <input aria-label="留言"><input aria-label="搜尋食材">
        <button aria-hidden="true">白飯（白米）</button>
        <button hidden style="display:block">冷泡茶</button>`, 'handbook');
      await controls.query.fill('水');
      assert.equal(await page.getByLabel('搜尋食材').inputValue(), '水');
      assert.equal(await webControls(page, 'manual').query.count(), 0);
      assert.equal(await controls.chapterHidden('白飯'), false);
      assert.equal(await controls.chapterHidden('冷泡茶'), false);
    });
  });
}
