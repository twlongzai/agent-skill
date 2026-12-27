#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('review-page.mjs', import.meta.url));
const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';
async function fixture(t, html) {
  const dir = await mkdtemp(join(tmpdir(), 'page-review-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'index.html');
  await writeFile(path, viewport + html);
  return path;
}

async function capture(path, out, expected, ...args) {
  const run = spawnSync(process.execPath, [script, path, '--out', out, ...args], { encoding: 'utf8' });
  assert.equal(run.status, expected, run.stderr + run.stdout);
  const report = JSON.parse(await readFile(join(out, 'review.json'), 'utf8'));
  assert.equal(report.exitCode, expected);
  assert.equal(report.visualReview, 'required');
  assert.deepEqual(report.captures.map(row => [row.width, row.height, row.touch]),
    [[1440, 900, false], [768, 1024, true], [390, 844, true]]);
  return report.captures;
}

test('captures each viewport after the expected state and saves the whole long page', async t => {
  const path = await fixture(t, '<main style="height:1200px"></main><script>setTimeout(() => document.querySelector("main").innerHTML = "<h1>Ready</h1>", 100)</script>');
  const out = path + '.ready';
  const rows = await capture(path, out, 0, '--ready', 'main h1');
  for (const row of rows) {
    assert.equal(row.samples[0].selector, 'h1');
    assert.equal(row.images.length, 2);
    for (const [index, image] of row.images.entries()) {
      const png = await readFile(join(out, image));
      assert.equal(png.toString('ascii', 1, 4), 'PNG');
      assert.equal(png.readUInt32BE(16), row.width);
      assert.equal(png.readUInt32BE(20), index ? row.scrollHeight : row.height);
    }
  }
});

test('isolates phone overflow, flags clipped text and verifies the source correction', async t => {
  const path = await fixture(t, `
    <h1 style="font-size:16px">Title</h1><p style="width:560px">Example</p>
    <h2 style="margin-top:110px">Section</h2><button style="width:60px;overflow:hidden">VeryLongLabel</button>`);
  const before = await capture(path, path + '.before', 1);
  assert.deepEqual(before.map(row => row.failures.length), [0, 0, 1]);
  assert.match(before[2].failures[0], /overflows/);
  for (const cue of ['clip', 'larger', 'gap']) assert.ok(before[2].warnings.some(w => w.includes(cue)));
  await writeFile(path, viewport + '<h1>Title</h1><p style="max-width:560px">Example</p><h2>Section</h2><button>VeryLongLabel</button>');
  const after = await capture(path, path + '.after', 0);
  assert.ok(after.every(row => !row.warnings.length));
});

test('reports incomplete coverage for missing local assets', async t => {
  const path = await fixture(t, '<link rel="stylesheet" href="./missing.css"><p>Visible fallback</p>');
  const rows = await capture(path, path + '.missing', 2);
  assert.ok(rows.every(row => row.incomplete.some(reason => reason.includes('missing.css'))));
});
