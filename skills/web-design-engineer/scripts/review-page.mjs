#!/usr/bin/env node
// Collect evidence from trusted local pages. Source repairs and visual review belong to the agent.
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const usage = 'Usage: node review-page.mjs <HTML-path-or-loopback-URL> --out <new-directory> [--ready <CSS-selector>]';
const sizes = [
  ['desktop', 1440, 900, false],
  ['tablet', 768, 1024, true],
  ['phone', 390, 844, true],
];

function chromiumEngine() {
  const require = createRequire(resolve('package.json'));
  for (const name of ['playwright', '@playwright/test']) {
    try { require.resolve(name); } catch { continue; }
    return require(name).chromium;
  }
  throw Error('Run from a project with Playwright and its Chromium browser installed.');
}

async function localPage(input) {
  if (isAbsolute(input) || !URL.canParse(input)) {
    if (!(await stat(input)).isFile()) throw Error('Expected an HTML file.');
    return pathToFileURL(input);
  }
  const url = new URL(input);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw Error('Use a local file path or a loopback HTTP(S) URL without credentials.');
  }
  return url;
}

// Runs in the page. Intentional scrolling inside code and tables is allowed.
// Geometry can prompt a closer look, but cannot establish the intended hierarchy.
function inspect(width) {
  const root = document.documentElement;
  const failures = [];
  const warnings = [];
  const samples = [];
  if (Math.abs(root.clientWidth - width) > 1) failures.push('Unexpected viewport width. Check the viewport meta tag.');
  if (root.scrollWidth > root.clientWidth + 1) failures.push('Document overflows horizontally.');
  if (!document.body.innerText.trim() && !document.querySelector('canvas, svg, img, video, iframe')) {
    failures.push('No visible page content detected.');
  }
  const visible = el => el.getClientRects().length && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const identify = el => el.id ? '#' + CSS.escape(el.id) :
    el.localName + [...el.classList].map(c => '.' + CSS.escape(c)).join('');
  let lastHeading = 0;
  const title = document.querySelector('h1');
  const titleSize = title && visible(title) ? parseFloat(getComputedStyle(title).fontSize) : null;
  for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,button,input,select,textarea,label,a,p,[role="button"]')) {
    if (!visible(el)) continue;
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const selector = identify(el);
    const heading = /^H[1-6]$/.test(el.tagName);
    const control = el.matches('button, [role="button"], input, select, textarea, nav a');
    if (heading) {
      const level = Number(el.tagName[1]);
      if (level > lastHeading + 1) warnings.push(selector + ' skips a heading level.');
      if (level > 1 && titleSize && parseFloat(style.fontSize) > titleSize) {
        warnings.push(selector + ' is larger than the page title.');
      }
      const previous = el.previousElementSibling;
      if (previous && visible(previous)) {
        const gap = box.top - previous.getBoundingClientRect().bottom;
        if (gap > 80) warnings.push(selector + ' follows a ' + Math.round(gap) + 'px gap. Check grouping.');
      }
      lastHeading = level;
    }
    if (heading || control) {
      samples.push({ selector, x: box.x, y: box.y, width: box.width, height: box.height, font: style.fontSize });
    }
    if (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(style.overflowX)) {
      warnings.push(selector + ' may clip content horizontally.');
    }
    if (el.clientHeight && el.scrollHeight > el.clientHeight + 1 && ['hidden', 'clip'].includes(style.overflowY)) {
      warnings.push(selector + ' may clip content vertically.');
    }
    if (control && !el.closest('[inert], [aria-hidden="true"]')) {
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (x >= 0 && x < width && y >= 0 && y < innerHeight && !el.contains(document.elementFromPoint(x, y))) {
        warnings.push(selector + ' center is covered or outside its scroll area.');
      }
    }
  }
  return { viewportWidth: root.clientWidth, scrollWidth: root.scrollWidth, scrollHeight: root.scrollHeight,
    failures, warnings: [...new Set(warnings)], samples };
}

async function capture(browser, url, out, ready, [device, width, height, touch]) {
  const result = { device, width, height, touch, images: [], failures: [], incomplete: [] };
  const context = await browser.newContext({
    viewport: { width, height }, isMobile: touch, hasTouch: touch, serviceWorkers: 'block',
  });
  try {
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin === url.origin && target.protocol === url.protocol) return route.continue();
      result.incomplete.push('Blocked cross-origin request to ' + target.origin);
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => result.failures.push(error.message));
    page.on('requestfailed', req => result.incomplete.push('Failed ' + req.resourceType() + ' ' + new URL(req.url()).pathname));
    page.on('response', res => {
      if (res.status() >= 400) result.failures.push('HTTP ' + res.status() + ' ' + new URL(res.url()).pathname);
    });
    await page.goto(url.href, { waitUntil: 'load' });
    if (ready) {
      const target = page.locator(ready);
      await target.waitFor({ state: 'visible' });
      if (!await target.evaluate(el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) {
        throw Error('Expected state is transparent or hidden.');
      }
    }
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    const { failures, ...metrics } = await page.evaluate(inspect, width);
    result.failures.push(...failures);
    Object.assign(result, metrics);
    for (const fullPage of metrics.scrollHeight > height + 1 ? [false, true] : [false]) {
      const name = width + 'x' + height + (fullPage ? '-full' : '') + '.png';
      if (fullPage && metrics.scrollHeight * metrics.scrollWidth > 24_000_000) {
        result.incomplete.push('Long page exceeds the capture budget. Inspect below the fold in sections.');
        break;
      }
      await page.screenshot({ path: join(out, name), fullPage, animations: 'disabled' });
      result.images.push(name);
    }
  } catch (error) {
    result.incomplete.push(error.message);
  } finally {
    await context.close();
  }
  console.log(device, result.images.join(' '), 'failures', result.failures.length,
    'warnings', result.warnings?.length ?? 0, 'incomplete', result.incomplete.length);
  return result;
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    out: { type: 'string' }, ready: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (values.help) return console.log(usage);
  if (positionals.length !== 1 || !values.out?.trim() || values.ready?.trim() === '') throw Error(usage);
  const url = await localPage(positionals[0]);
  const out = resolve(values.out);
  const chromium = chromiumEngine();
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out); // Never mix a new pass with stale evidence.
  const browser = await chromium.launch({ args: ['--proxy-server=http://127.0.0.1:1'] });
  try {
    const captures = [];
    for (const size of sizes) captures.push(await capture(browser, url, out, values.ready, size));
    const status = captures.some(c => c.incomplete.length) ? 2 : captures.some(c => c.failures.length) ? 1 : 0;
    const report = { page: url.origin === 'null' ? url.pathname : url.origin + url.pathname,
      engine: 'Chromium ' + browser.version(), exitCode: status, visualReview: 'required', captures };
    const path = join(out, 'review.json');
    await writeFile(path, JSON.stringify(report, null, 2) + '\n');
    console.log('Open the PNGs and inspect', path);
    process.exitCode = status;
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 2; });
