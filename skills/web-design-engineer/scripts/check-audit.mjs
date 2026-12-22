#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const audit = fileURLToPath(new URL('./audit-ui.mjs', import.meta.url));
const browserTests = process.argv.includes('--browser');
const chromeOption = process.argv.indexOf('--chrome');
const chrome = chromeOption === -1 ? [] : ['--chrome', process.argv[chromeOption + 1]];

async function run(args) {
  try {
    const result = await exec(process.execPath, [audit, ...args], { timeout: 75000 });
    return { code: 0, ...result };
  } catch (error) {
    if (typeof error.code !== 'number') throw error;
    return { code: error.code, stdout: error.stdout, stderr: error.stderr };
  }
}

async function report(args, expected) {
  const result = await run([...args, '--json']);
  assert.equal(result.code, expected, result.stderr || result.stdout);
  const data = JSON.parse(result.stdout);
  assert.equal(data.status, ['pass', 'fail', 'unverified'][expected]);
  assert.ok(Array.isArray(data.coverage));
  assert.ok(data.unverified.length, 'coverage limits must remain visible');
  for (const finding of data.findings) {
    assert.ok(finding.checkId && finding.message);
    assert.ok(['FAIL', 'WARN', 'ADVICE', 'ERROR'].includes(finding.severity));
    assert.ok(Object.hasOwn(finding, 'viewport') && Object.hasOwn(finding, 'selector'));
  }
  return data;
}

async function temporary(t) {
  const folder = await mkdtemp(join(tmpdir(), 'check-ui-audit-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

test('help succeeds even without a browser or target', async () => {
  const result = await run(['--help']);
  assert.equal(result.code, 0, result.stderr);
  for (const flag of ['--root', '--sizes', '--out', '--json', '--chrome', '--allow-remote', '--preset',
    '--mobile', '--dpr', '--require-visible', '--fail-on-api-error']) {
    assert.ok(result.stdout.includes(flag), `help should describe ${flag}`);
  }
});

test('malformed arguments never produce a passing report', async () => {
  for (const args of [[], ['--unknown'], ['a.html', '--sizes', '390x0'], ['a.html', '--sizes', '390x844,'],
    ['a.html', '--root'], ['a.html', 'b.html'], ['a.html', '--preset', 'unsupported'],
    ['https://example.com/'], ['http://localhost.example.com/'], ['ws://localhost/']]) {
    const data = await report(args, 2);
    assert.equal(data.coverage.length, 0);
    assert.ok(data.findings.some(finding => finding.severity === 'ERROR'));
  }
});

test('mobile and asynchronous options reject unsafe or invalid arguments before launch', async () => {
  for (const [args, message] of [
    [['--dpr', '2'], /requires --mobile/],
    ...['0.5', '4.1', 'Infinity', '2px', '0x2'].map(ratio => [['--mobile', '--dpr', ratio], /--dpr/]),
    [['--mobile', '--dpr', '4', '--sizes', '4096x4096', '--out', 'unused'], /24 million pixels/],
    [['--require-visible', '  '], /--require-visible/],
  ]) {
    const data = await report(['a.html', ...args], 2);
    assert.equal(data.coverage.length, 0);
    assert.match(data.findings[0].message, message);
  }
});

test('missing browser and invalid local roots report setup errors', async (t) => {
  const folder = await temporary(t);
  const root = join(folder, 'public');
  const page = join(root, 'index.html');
  const outside = join(folder, 'secret.html');
  const alias = join(root, 'alias.html');
  await mkdir(root);
  await writeFile(page, '<title>Local</title>');
  await writeFile(outside, 'Outside the local site');
  await symlink(outside, alias);
  const missing = ['--chrome', join(folder, 'missing-chrome')];
  const noBrowser = await report([page, ...missing], 2);
  assert.match(noBrowser.findings[0].message, /chrome|chromium/i);
  for (const file of [outside, alias]) {
    const escaped = await report([file, '--root', root, ...missing], 2);
    assert.match(escaped.findings[0].message, /root/i);
  }
});

const purplePage = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Operations</title>
<style>body{font-family:system-ui;color:#57258d} button,input{min-height:28px}
  button:focus-visible{outline:3px solid purple}</style>
<main><h1>Operations</h1><figure><img alt="" width="24" height="24" src="icon.svg">
<span id="chart-description" aria-label="Quarterly sales"></span>
<img aria-labelledby="chart-description" width="24" height="24" src="icon.svg">
<img title="Customer retention chart" width="24" height="24" src="icon.svg">
<figcaption>Data appears in local time.</figcaption></figure>
<label for="search">Search reports</label> <input id="search" type="search">
<button onclick="throw Error('The audit activated a button')">Find</button></main>`;

test('Chrome passes a legitimate purple dashboard and writes requested evidence', { skip: !browserTests }, async (t) => {
  const folder = await temporary(t);
  const page = join(folder, 'dashboard #1.html');
  const output = join(folder, 'evidence');
  await writeFile(page, purplePage);
  await writeFile(join(folder, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle fill="purple" r="12" cx="12" cy="12"/></svg>');
  const data = await report([page, '--sizes', '390x844,320x640', '--out', output, ...chrome], 0);
  assert.equal(data.coverage.length, 2);
  assert.ok(!Object.hasOwn(data, 'options'));
  for (const viewport of data.coverage) {
    assert.ok(viewport.completed);
    assert.ok(!Object.hasOwn(viewport.observations, 'mobile'));
    assert.ok(viewport.observations.focus.steps.length);
    assert.equal(viewport.observations.reducedMotion.matches, true);
    assert.ok(viewport.observations.resources.image.count >= 1);
    assert.equal(viewport.observations.layout.visibleImages, 3);
    const screenshot = await readFile(join(output, `${viewport.viewport}.png`));
    assert.ok(screenshot.subarray(1, 4).equals(Buffer.from('PNG')));
    assert.equal(`${screenshot.readUInt32BE(16)}x${screenshot.readUInt32BE(20)}`, viewport.viewport);
  }
  const saved = JSON.parse(await readFile(join(output, 'audit.json'), 'utf8'));
  assert.deepEqual(saved, data);
  const marketing = await report([page, '--sizes', '390x844', '--preset', 'marketing', ...chrome], 0);
  assert.ok(marketing.findings.some(finding => finding.severity === 'ADVICE'));
});

test('mobile Chromium waits for a delayed visible match without clicking and captures scaled pixels', { skip: !browserTests }, async (t) => {
  const folder = await temporary(t);
  const page = join(folder, 'mobile.html');
  const output = join(folder, 'evidence');
  await writeFile(page, `<!doctype html><html lang="en"><title>Mobile</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>button { display:none } @media (pointer:coarse) { body.ready button { display:block } }</style>
    <h1>Results</h1><div data-state="ready" hidden></div>
    <button data-state="ready" onclick="throw Error('Do not activate this control')">Continue</button>
    <script>window.addEventListener('load', () => setTimeout(() => document.body.classList.add('ready'), 950));</script>`);
  const selector = '[data-state="ready"]';
  const data = await report([page, '--mobile', '--sizes', '390x844', '--out', output, '--require-visible', selector,
    '--fail-on-api-error', ...chrome], 0);
  assert.deepEqual(data.options, { mobile: true, dpr: 2, requireVisible: selector, failOnApiError: true });
  const { mobile, requiredVisible, apiRequests, layout } = data.coverage[0].observations;
  assert.equal(mobile.dpr, 2);
  assert.ok(mobile.maxTouchPoints > 0);
  assert.equal(mobile.coarsePointer, true);
  assert.equal(mobile.hover, false);
  assert.match(mobile.viewportMeta, /width=device-width/);
  assert.equal(layout.viewportWidth, 390);
  assert.equal(mobile.visualViewportWidth, 390);
  assert.equal(requiredVisible.visible, true);
  assert.equal(requiredVisible.selector, selector);
  assert.equal(apiRequests, 0);
  const screenshot = await readFile(join(output, '390x844.png'));
  assert.deepEqual([screenshot.readUInt32BE(16), screenshot.readUInt32BE(20)], [780, 1688]);
});

test('mobile hidden action and API failures are reported together while desktop keeps warnings', { skip: !browserTests }, async (t) => {
  const folder = await temporary(t);
  const page = join(folder, 'api.html');
  await writeFile(page, `<!doctype html><html lang="en"><title>API</title><h1>Orders</h1>
    <style>@media (pointer: coarse) { #next { opacity: 0 } }</style>
    <button id="next">Next page</button>
    <script>
      fetch('fetch-missing.json');
      const request = new XMLHttpRequest();
      request.open('GET', 'xhr-missing.json');
      request.send();
    </script>`);
  const args = [page, '--sizes', '360x800', '--require-visible', '#next', ...chrome];
  const desktop = await report(args, 0);
  const strictDesktop = await report([...args, '--fail-on-api-error'], 1);
  assert.equal(strictDesktop.coverage[0].observations.requiredVisible.visible, true);
  assert.equal(strictDesktop.findings.filter(finding => finding.severity === 'FAIL').length, 2);
  const mobile = await report([...args, '--mobile', '--dpr', '2.5', '--fail-on-api-error'], 1);
  for (const [data, severity] of [[desktop, 'WARN'], [strictDesktop, 'FAIL'], [mobile, 'FAIL']]) {
    for (const type of ['Fetch', 'XHR']) {
      assert.ok(data.findings.some(finding => finding.checkId === 'resource-error' && finding.severity === severity &&
        finding.message.startsWith(type + ' HTTP 404')), JSON.stringify(data.findings));
    }
  }
  assert.equal(mobile.coverage[0].observations.mobile.dpr, 2.5);
  assert.equal(mobile.coverage[0].observations.apiRequests, 2);
  assert.equal(mobile.coverage[0].observations.requiredVisible.visible, false);
  assert.ok(mobile.findings.some(finding => finding.checkId === 'required-visible' && finding.severity === 'FAIL' && finding.selector === '#next'));
  assert.ok(mobile.findings.some(finding => finding.checkId === 'mobile-viewport' && finding.severity === 'WARN'));
});

test('missing and invalid selectors preserve unrelated failures and distinguish incomplete checks', { skip: !browserTests }, async (t) => {
  const folder = await temporary(t);
  const page = join(folder, 'missing.html');
  await writeFile(page, `<!doctype html><html lang="en"><title>Missing</title><h1>Missing</h1>
    <script>throw Error('fixture runtime error')</script>`);
  for (const [selector, code] of [['#absent', 1], ['[', 2]]) {
    const data = await report([page, '--sizes', '320x640', '--require-visible', selector, ...chrome], code);
    assert.ok(data.findings.some(finding => finding.checkId === 'runtime-exception' && finding.severity === 'FAIL'));
    assert.equal(data.coverage[0].completed, code === 1);
    if (code === 1) assert.ok(data.findings.some(finding => finding.checkId === 'required-visible' && finding.selector === selector));
    else assert.ok(data.findings.some(finding => finding.severity === 'ERROR' && finding.message.includes('Invalid CSS selector')));
  }
});

test('Chrome exits 1 for observed quality failures and keeps design advice separate', { skip: !browserTests }, async (t) => {
  const folder = await temporary(t);
  const page = join(folder, 'broken.html');
  await writeFile(page, `<!doctype html><meta charset="utf-8">
    <main style="width:800px"><h1>Example</h1><h3>Skipped level</h3><input id="orphan">
    <button id="nameless" style="height:12px;width:12px;padding:0"></button>
    <img id="broken" src="missing.png" width="100" height="100"></main>
    <script>
      document.addEventListener('keydown', event => {
        if (event.key === 'Tab') {
          // Complete the response within the input event so the test does not depend on network timing.
          const request = new XMLHttpRequest();
          request.open('GET', 'tab-missing.png', false);
          request.send();
        }
      }, { once: true });
      throw Error('fixture runtime error');
    </script>`);
  const data = await report([page, '--sizes', '320x640', '--preset', 'marketing', ...chrome], 1);
  const failed = new Set(data.findings.filter(finding => finding.severity === 'FAIL').map(finding => finding.checkId));
  for (const id of ['horizontal-overflow', 'broken-image', 'image-alternative', 'control-name', 'document-language',
    'document-title', 'runtime-exception', 'resource-error']) assert.ok(failed.has(id), id);
  assert.ok(data.findings.some(finding => finding.checkId === 'control-name' && finding.selector === '#orphan'));
  assert.ok(data.findings.some(finding => finding.checkId === 'tap-target' && finding.severity === 'WARN'));
  assert.ok(data.findings.some(finding => finding.severity === 'ADVICE'));
  assert.ok(data.findings.some(finding => finding.checkId === 'resource-error' && finding.message.includes('tab-missing.png')));
});

test('Chrome cannot read symlinked subresources outside the selected root', { skip: !browserTests }, async (t) => {
  const folder = await temporary(t);
  const root = join(folder, 'site');
  const outside = join(folder, 'outside.js');
  await mkdir(root);
  await writeFile(outside, 'throw Error("outside file was executed")');
  await symlink(outside, join(root, 'escape.js'));
  const page = join(root, 'index.html');
  await writeFile(page, `<!doctype html><html lang="en"><title>Site</title><h1>Site</h1>
    <script src="escape.js"></script><script src="/..%2foutside.js"></script>`);
  const data = await report([page, '--root', root, '--sizes', '390x844', ...chrome], 1);
  assert.ok(data.findings.some(finding => finding.checkId === 'resource-error' && finding.message.includes('escape.js')));
  assert.ok(data.findings.some(finding => finding.checkId === 'resource-error' && finding.message.includes('HTTP 403') &&
    finding.message.includes('outside.js')));
  assert.ok(!data.findings.some(finding => finding.message.includes('outside file was executed')));
});

test('Chrome reports failed navigation and blocked remote loads as incomplete', { skip: !browserTests }, async (t) => {
  const server = createServer((request, response) => {
    if (request.url === '/redirect') response.writeHead(302, { Location: 'https://example.invalid/' }).end();
    else if (request.url === '/missing') response.writeHead(404).end('Missing');
    else if (request.url === '/mobile') response.setHeader('Content-Type', 'text/html').end(`<!doctype html><html lang="en">
      <title>Local</title><h1>Local</h1><script>fetch('https://example.invalid/api').catch(() => {});</script>`);
    else response.setHeader('Content-Type', 'text/html').end(`<!doctype html><html lang="en">
      <title>External asset</title><h1>External asset</h1><script src="https://example.invalid/app.js"></script>`);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/missing', '/redirect', '/asset']) {
    const data = await report([url + path, '--sizes', '320x640', ...chrome], 2);
    assert.ok(data.coverage.some(viewport => !viewport.completed));
  }
  const data = await report([url + '/mobile', '--sizes', '390x844', '--mobile', '--require-visible', 'h1', '--fail-on-api-error', ...chrome], 2);
  assert.ok(data.findings.some(finding => finding.severity === 'ERROR' && finding.message.includes('blocked by default')));
});
