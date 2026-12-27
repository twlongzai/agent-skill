// No browser or Playwright package is required for these preflight checks.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { hasNewMessage, quizHint, readSites, riceAmounts } from './run_web_flows.mjs';

test('an existing alert cannot stand in for a new validation error', () => {
  const valid = ['離線模式', ''];
  assert.equal(hasNewMessage(valid, ['離線模式', ' ']), false);
  assert.equal(hasNewMessage(valid, ['離線模式', '請輸入 1 到 8 的整數']), true);
});

test('quiz feedback must change after a wrong answer without showing success', () => {
  const initial = ['第一章', ''];
  assert.equal(quizHint(initial, ['第一章', '請再試試看']), true);
  assert.equal(quizHint(initial, ['第一章', '  ']), false);
  assert.equal(quizHint(initial, ['第一章', '答對了']), false);
  assert.equal(quizHint(initial, ['第一章', '請重試', '答對了']), false);
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'flow-tests-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cases = { data: { id: 'data' } };
  for (const id of [
    'handbook', 'repeat', 'handbook_3', 'quiz', 'quiz_2', 'quiz_3', 'family', 'family_2', 'family_3',
    'simple', 'simple_2', 'simple_3', 'manual', 'manual_2', 'manual_3', 'calculator', 'calculator_2', 'calculator_3',
  ]) {
    const [name, attempt = '1'] = (id === 'repeat' ? 'handbook_2' : id).split('_');
    mkdirSync(join(root, id));
    writeFileSync(join(root, id, 'index.html'), id);
    cases[id] = { id, case: name, attempt: Number(attempt), output_sha256: createHash('sha256').update(id).digest('hex') };
  }
  const save = () => writeFileSync(join(root, 'results.json'), JSON.stringify({ cases }));
  save();
  return { root, cases, save };
}

test('all eighteen sites are required even if activation failed', t => {
  const { root, cases, save } = fixture(t);
  cases.repeat.passed = false;
  save();
  const sites = readSites(root);
  assert.equal(sites.length, 18);
  assert.equal(sites.find(site => site.tag === 'repeat').kind, 'handbook');
  assert.equal(sites.find(site => site.tag === 'calculator_3').html.toString(), 'calculator_3');
  delete cases.simple_2;
  save();
  assert.throws(() => readSites(root), /19 attempts/);
});

test('mismatched attempt numbers and altered bytes fail before any browser starts', t => {
  const { root, cases, save } = fixture(t);
  cases.manual_3.attempt = 1;
  save();
  assert.throws(() => readSites(root), /Invalid attempt/);
  cases.manual_3.attempt = 3;
  save();
  writeFileSync(join(root, 'manual_3', 'index.html'), 'different');
  assert.throws(() => readSites(root), /Artifact mismatch/);
});

test('a symlink cannot substitute for the reviewed regular file', t => {
  const { root } = fixture(t);
  const path = join(root, 'simple', 'index.html');
  const other = join(root, 'other');
  writeFileSync(other, 'simple');
  rmSync(path);
  symlinkSync(other, path);
  assert.throws(() => readSites(root), /Invalid attempt/);
});

test('a page must show the right quantity and unit for each ingredient', () => {
  for (let count = 1; count <= 8; count++) {
    assert.equal(riceAmounts('白米： ' + 90 * count + ' 克\n水 ' + 120 * count + ' 毫升', count), true);
  }
  assert.equal(riceAmounts('白米 360 g 水 480 mL', 4), true);
  for (const wrong of ['白米480克 水360毫升', '白米1360克 水480毫升', '白米360毫升 水480克', '白米360克 480毫升']) {
    assert.equal(riceAmounts(wrong, 4), false);
  }
});
