#!/usr/bin/env node
// Browser checks for the bundled reading site. Each test gets a fresh browser context.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';

const usage = 'Run node <skill>/scripts/check-mobile.mjs from a directory with playwright or @playwright/test and matching Chromium and WebKit binaries. Tests the bundled static template only.';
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

const template = new URL('../assets/static-site-template/', import.meta.url).href;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.md': 'text/markdown' };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    const type = types[extname(path)];
    if (!type || !/^\/[\w./-]+$/.test(path)) return res.writeHead(404).end();
    const body = await readFile(new URL(template + path.slice(1)));
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
let origin;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port + '/';
});
after(() => server.close());

async function settled(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

async function expand(page) {
  await page.locator('.sidebar-toggle').tap();
  await page.locator('.layout-sidebar[aria-hidden="false"]').waitFor();
  await settled(page);
}

async function tapTopResult(page, href) {
  const results = page.locator('#site-search-results .site-search-result');
  // Check ranking separately so a matching link lower in the list cannot pass.
  assert.equal(await results.first().getAttribute('href'), href);
  await results.and(page.locator(`a[href="${href}"]`)).tap();
}

async function checkWidth(page) {
  const { width } = page.viewportSize();
  const [client, scroll] = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
  assert.equal(client, width);
  assert.ok(scroll <= width + 1, page.url() + ' overflows at ' + width + 'px');
}

// Hold the actual response until the test has established the pre-render state.
async function holdArticle(page) {
  const gate = Promise.withResolvers();
  await page.route(origin + '*/article.md', async route => {
    await gate.promise;
    await route.continue();
  }, { times: 1 });
  return gate.resolve;
}

for (const [engine, device] of [['chromium', 'Pixel 5'], ['webkit', 'iPhone 13']]) {
  describe(engine + ' / ' + device + ' emulation', { timeout: 120000 }, () => {
    let browser;
    before(async () => {
      browser = await playwright[engine].launch();
      console.log(engine, browser.version());
    });
    after(async () => browser?.close());

    async function open(t, options = {}) {
      const ctx = await browser.newContext({ ...playwright.devices[device], locale: 'zh-TW', ...options });
      t.after(() => ctx.close());
      const errors = [];
      await ctx.route(/^https?:/, route => {
        if (route.request().url().startsWith(origin)) return route.continue();
        errors.push('Unexpected remote request: ' + route.request().url());
        return route.abort();
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(5000);
      page.on('pageerror', error => errors.push(error.message));
      t.after(() => assert.deepEqual(errors, []));
      return page;
    }

    it('keeps focus in the open drawer and closes by touch, backdrop and Escape without moving the reader', async t => {
      const page = await open(t);
      await page.goto(origin + 'zh-TW/page.html');
      const toggle = page.locator('.sidebar-toggle');
      const box = await toggle.boundingBox();
      await page.evaluate(() => window.scrollTo(0, 120));
      const y = await page.evaluate(() => scrollY);
      assert.ok(y > 0, 'The page must be scrolled before opening the drawer');
      for (const action of ['same spot', 'backdrop', 'Escape']) {
        await expand(page);
        const dialog = page.getByRole('dialog', { name: '網站導覽' });
        assert.equal(await dialog.count(), 1);
        assert.equal(await dialog.getAttribute('aria-modal'), 'true');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        const close = dialog.getByRole('button', { name: '關閉選單', exact: true });
        assert.ok(await close.evaluate(el => document.activeElement === el));
        await toggle.evaluate(el => el.focus());
        assert.ok(await close.evaluate(el => document.activeElement === el), 'Background took focus');
        await page.keyboard.press('Shift+Tab');
        assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
        await page.keyboard.press('Tab');
        assert.ok(await close.evaluate(el => document.activeElement === el));
        if (action === 'same spot') await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        if (action === 'backdrop') await page.touchscreen.tap(page.viewportSize().width - 8, 80);
        if (action === 'Escape') {
          await page.getByRole('searchbox').focus();
          await page.keyboard.press('Escape');
        }
        await settled(page);
        assert.equal(page.url(), origin + 'zh-TW/page.html');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.ok(await toggle.evaluate(el => document.activeElement === el));
        assert.equal(await page.locator('.layout-sidebar').getAttribute('aria-hidden'), 'true');
        assert.equal(await page.locator('.layout-sidebar :is(a, button, input)').evaluateAll(
          controls => controls.some(el => el.tabIndex >= 0)), false);
        assert.equal(await page.evaluate(() => scrollY), y);
      }
    });

    it('keeps section, page and language links reachable after rotating and searching', async t => {
      const page = await open(t);
      await page.goto(origin + 'zh-TW/page.html');
      await expand(page);
      await page.getByRole('searchbox').fill('Markdown');
      for (const [width, height] of [[844, 390], [800, 360], [320, 568]]) {
        await page.setViewportSize({ width, height });
        await checkWidth(page);
        const links = page.locator('.site-nav a, .language-switcher a');
        assert.equal(await links.count(), 7);
        for (const link of await links.all()) {
          await link.scrollIntoViewIfNeeded();
          assert.ok(await link.evaluate(el => {
            const r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }), 'Unreachable link at ' + width + 'px: ' + await link.textContent());
        }
      }
      await page.locator('.site-nav a[href="#details"]').tap();
      await page.waitForURL('**/page.html#details');
      assert.equal(await page.locator('.sidebar-toggle').getAttribute('aria-expanded'), 'false');
    });

    it('applies the reading grid and switches from drawer to sidebar at the token breakpoints', async t => {
      const page = await open(t, { isMobile: false, hasTouch: false, reducedMotion: 'reduce' });
      await page.goto(template + 'en/page.html');
      for (const [width, columns, margin, title] of [
        [639, 4, 16, 32], [640, 8, 24, 36], [1023, 8, 24, 36], [1024, 12, 32, 40],
      ]) {
        await page.setViewportSize({ width, height: 900 });
        const desktop = width >= 1024;
        await page.locator(`.sidebar-toggle[aria-expanded="${desktop}"]`).waitFor();
        await checkWidth(page);
        const layout = await page.evaluate(() => {
          const root = getComputedStyle(document.documentElement);
          const token = name => root.getPropertyValue(name).trim();
          return {
            breakpoints: [token('--breakpoint-tablet'), token('--breakpoint-desktop')],
            columns: token('--grid-columns'), margin: token('--grid-margin'),
            title: getComputedStyle(document.querySelector('h1')).fontSize,
            readingWidth: parseFloat(token('--reading-width')) * parseFloat(root.fontSize),
            left: document.querySelector('main').getBoundingClientRect().left,
            sidebarWidth: document.querySelector('.layout-sidebar').getBoundingClientRect().width,
          };
        });
        assert.deepEqual(layout.breakpoints, ['640px', '1024px']);
        assert.equal(layout.columns, String(columns));
        assert.equal(layout.margin, margin + 'px');
        assert.equal(layout.title, title + 'px');
        assert.equal(await page.locator('.layout-sidebar').isVisible(), desktop);
        const sidebar = desktop ? layout.sidebarWidth : 0;
        const inset = Math.max(margin, (width - sidebar - layout.readingWidth) / 2);
        assert.equal(layout.left, sidebar + inset, 'Reading column misaligned at ' + width + 'px');
      }
      // An override catches literal values that happen to match the default scale.
      await page.addStyleTag({ content: ':root { --type-title: 37px }' });
      assert.equal(await page.locator('h1').evaluate(el => getComputedStyle(el).fontSize), '37px');
    });

    it('keeps 44px touch targets across drawer and desktop layouts', async t => {
      const page = await open(t);
      await page.goto(origin + 'en/page.html');
      await expand(page);
      for (const width of [page.viewportSize().width, 932, 1024]) {
        await page.setViewportSize({ width, height: 430 });
        await page.waitForFunction(isWide => document.querySelector('.page-wrapper').inert !== isWide, width >= 1024);
        await settled(page);
        assert.ok(await page.getByRole('searchbox').isVisible());
        const controls = page.locator('.sidebar-toggle, .layout-sidebar :is(a, button, input):visible');
        const small = await controls.evaluateAll(elements => elements.filter(el => {
          const { width, height } = el.getBoundingClientRect();
          return width < 44 || height < 44;
        }).map(el => el.className || el.textContent));
        assert.deepEqual(small, [], 'Small touch targets at ' + width + 'px: ' + small);
      }
      assert.ok(await page.locator('.sidebar-toggle').isVisible());
    });

    it('defers live search during Chinese composition and ignores duplicate and cancelled input', async t => {
      const page = await open(t);
      await page.goto(origin + 'zh-TW/page.html');
      await expand(page);
      const field = page.getByRole('searchbox');
      const state = await field.evaluate(input => {
        const results = document.querySelector('#site-search-results');
        function change(value, isComposing) {
          input.value = value;
          input.dispatchEvent(new InputEvent('input', { isComposing, bubbles: true }));
        }
        input.dispatchEvent(new CompositionEvent('compositionstart'));
        change('ㄔ', true);
        const hidden = results.hidden;
        input.value = '程式碼';
        input.dispatchEvent(new CompositionEvent('compositionend'));
        const first = results.querySelector('a');
        change('程式碼', false);
        input.dispatchEvent(new CompositionEvent('compositionstart'));
        change('程式碼ㄅ', true);
        input.value = '程式碼';
        input.dispatchEvent(new CompositionEvent('compositionend'));
        return [hidden, first?.getAttribute('href'), first === results.querySelector('a')];
      });
      assert.deepEqual(state, [true, 'markdown.html#程式碼與表格', true]);
      assert.equal(await page.getByRole('link', { name: /程式碼與表格/ }).count(), 1);
      await field.fill('not-a-match');
      await page.getByText('找不到結果').waitFor();
      await field.fill('');
      assert.ok(await page.locator('#site-search-results').isHidden());
    });

    for (const mode of ['http', 'file']) {
      it(mode + ' routes both locales, searches, renders Markdown and navigates back', async t => {
        const page = await open(t);
        const base = mode === 'http' ? origin : template;
        if (mode === 'file') {
          await page.addInitScript(() => {
            Object.defineProperty(window, 'localStorage', {
              get() { throw new DOMException('Storage disabled', 'SecurityError'); },
            });
          });
        }
        await page.goto(base + 'index.html');
        await page.waitForURL(base + 'zh-TW/index.html');
        await checkWidth(page);
        await expand(page);
        await page.locator('.language-switcher a[hreflang="en"]').tap();
        await page.waitForURL(base + 'en/index.html');
        assert.equal(await page.locator('html').getAttribute('lang'), 'en');
        await expand(page);
        await page.getByRole('searchbox').fill('Code and Tables');
        await tapTopResult(page, 'markdown.html#code-and-tables');
        await page.waitForURL(base + 'en/markdown.html#code-and-tables');
        await page.locator('pre code .token').first().waitFor();
        await checkWidth(page);
        await expand(page);
        await page.locator('.language-switcher a[hreflang="zh-TW"]').tap();
        await page.waitForURL(base + 'zh-TW/markdown.html');
        await page.getByRole('heading', { name: '程式碼與表格' }).waitFor();
        await page.locator('.page-nav-link.prev').tap();
        await page.waitForURL(base + 'zh-TW/page.html');
        await page.goBack();
        await page.waitForURL(base + 'zh-TW/markdown.html');
        await page.locator('.page-nav-home').tap();
        await page.waitForURL(base + 'zh-TW/index.html');
      });
    }

    it('positions a delayed Markdown search result below the header and respects Back', async t => {
      const page = await open(t, { viewport: { width: 320, height: 568 } });
      await page.goto(origin + 'zh-TW/page.html');
      await expand(page);
      await page.getByRole('searchbox').fill('程式碼');
      const release = await holdArticle(page);
      try {
        await tapTopResult(page, 'markdown.html#程式碼與表格');
        await page.waitForURL('**/markdown.html#*');
        await page.locator('.markdown-status').waitFor();
        assert.equal(await page.locator('.page-nav, .page-footer').count(), 0, 'Trailing controls would move on load');
        assert.equal(await page.locator('#程式碼與表格').count(), 0);
      } finally { release(); }
      await page.locator('.page-nav').waitFor();
      await page.locator('.page-footer').waitFor();
      await page.waitForFunction(() => {
        const r = document.getElementById('程式碼與表格')?.getBoundingClientRect();
        return r && r.top >= document.querySelector('.menu-bar').getBoundingClientRect().bottom && r.bottom <= innerHeight;
      });
      // Leave at the top. A delayed article must not reapply the old fragment on history traversal.
      await page.evaluate(() => scrollTo(0, 0));
      await page.goto(origin + 'zh-TW/page.html');
      const resume = await holdArticle(page);
      try {
        await page.goBack();
        await page.waitForURL('**/markdown.html#*');
      } finally { resume(); }
      await page.locator('#程式碼與表格').waitFor();
      assert.equal(await page.evaluate(() => scrollY), 0);
    });

    it('does not steal the reading position if the reader scrolls while Markdown loads', async t => {
      const page = await open(t, { viewport: { width: 320, height: 568 } });
      const release = await holdArticle(page);
      try {
        await page.goto(origin + 'en/markdown.html#code-and-tables');
        await page.addStyleTag({ content: '.markdown-page { min-height: 1600px }' });
        // Mobile WebKit has no mouse wheel. Move the page while the response is pending.
        await page.evaluate(() => scrollTo(0, 180));
        await page.waitForFunction(() => scrollY === 180);
      } finally { release(); }
      await page.locator('#code-and-tables').waitFor();
      await settled(page);
      assert.equal(await page.evaluate(() => scrollY), 180);
    });

    it('sanitizes rendered HTML and falls back to inline Markdown on HTTP failure', async t => {
      const page = await open(t);
      const article = origin + 'en/article.md';
      const sample = '# Sanitizer check\n\n<a href="javascript:void(0)" onclick="void 0">Sample</a>\n\n<script type="text/plain">ignored</script>';
      await page.route(article, route => route.fulfill({ contentType: 'text/markdown', body: sample }), { times: 1 });
      await page.goto(origin + 'en/markdown.html');
      await page.getByRole('heading', { name: 'Sanitizer check' }).waitFor();
      assert.equal(await page.locator('article a').innerText(), 'Sample');
      assert.equal(await page.locator('article script, article [onclick], article a[href]').count(), 0);
      await page.route(article, route => route.fulfill({ status: 503 }));
      await page.reload();
      await page.getByRole('heading', { name: 'Code and Tables' }).waitFor();
      await page.locator('article pre code .token').first().waitFor();
    });

    it('preserves readable Markdown at large text sizes in dark mode with reduced motion', async t => {
      const page = await open(t, { viewport: { width: 320, height: 568 }, reducedMotion: 'reduce', colorScheme: 'dark' });
      await page.goto(origin + 'zh-TW/markdown.html');
      await page.locator('article table').waitFor();
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await checkWidth(page);
      const region = page.locator('.table-scroll');
      await page.locator('.table-scroll[tabindex="0"]').waitFor();
      assert.ok(await region.evaluate(el => {
        el.scrollLeft = 48;
        return el.scrollLeft > 0;
      }), 'A wide Markdown table should scroll within its own region');
      assert.ok(await page.evaluate(() => {
        const rgb = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
        return rgb.slice(0, 3).every(n => n < 128);
      }));
      await expand(page);
      assert.equal(await page.locator('.layout-sidebar').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
      await page.locator('.sidebar-brand span:last-child').evaluate(el => { el.textContent = '行動版操作手冊'.repeat(5); });
      await page.getByRole('searchbox').fill('程式碼');
      await page.locator('.site-search-result').tap({ trial: true });
      await page.locator('.language-switcher a[hreflang="en"]').tap({ trial: true });
      await page.getByRole('button', { name: '關閉選單', exact: true }).tap();
    });

    it('retains desktop sidebar preferences, panel toggles and page order', async t => {
      const page = await open(t, { isMobile: false, hasTouch: false, viewport: { width: 1280, height: 800 } });
      await page.goto(origin + 'en/page.html');
      const toggle = page.locator('.sidebar-toggle');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      const panel = page.getByRole('button', { name: 'On this page', exact: true });
      await panel.click();
      assert.ok(await page.locator('#site-page-sections').isHidden());
      await panel.click();
      await page.locator('#site-page-sections').waitFor();
      await toggle.click();
      await page.reload();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      await toggle.click();
      await page.locator('.page-nav-link.next').click();
      await page.waitForURL('**/en/markdown.html');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      await checkWidth(page);
    });
  });
}
