import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { validateContent } from './check-content.mjs';

const cli = fileURLToPath(new URL('./check-content.mjs', import.meta.url));

test('standalone CLI help explains modes and exit codes', () => {
  const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.equal(help.stderr, '');
  assert.match(help.stdout, /Usage:.*<brief\.json> <manifest\.json>/);
  assert.match(help.stdout, /Draft.*warnings/i);
  assert.match(help.stdout, /Release.*required/i);
  assert.match(help.stdout, /0.*1.*2/);

  const malformed = spawnSync(process.execPath, [cli, '--help', '--release'], { encoding: 'utf8' });
  assert.equal(malformed.status, 2);
});

function readExample(name) {
  return JSON.parse(readFileSync(new URL(`../assets/${name}.example.json`, import.meta.url), 'utf8'));
}

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'web-design-content-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const root = join(directory, 'site');
  mkdirSync(root);
  writeFileSync(join(root, 'hero.jpg'), 'Fixture');
  const brief = readExample('content-brief');
  const manifest = readExample('asset-manifest');
  return { directory, root, brief, manifest };
}

function confirmed(fixture) {
  const { brief, manifest } = fixture;
  Object.assign(brief.primaryAction, {
    label: '聯絡訂購', target: '#contact', source: 'Existing page', status: 'verified',
  });
  Object.assign(brief.facts[0], { value: '週六', source: 'Existing page', status: 'verified' });
  Object.assign(manifest.assets[0], {
    status: 'client', localPath: 'hero.jpg', source: 'Client photo library',
    license: 'Client approved for the landing page', alt: '桌上的麵包',
  });
  return fixture;
}

function fields(issues) {
  return issues.map(({ field }) => field);
}

test('blank example templates warn in draft and fail release only for required unresolved records', (t) => {
  const { brief, manifest, root } = fixture(t);
  const draft = validateContent(brief, manifest, { root });
  assert.equal(draft.mode, 'draft');
  assert.equal(draft.outcome, 'pass');
  assert.deepEqual(draft.failures, []);
  assert.deepEqual(fields(draft.warnings), ['brief.primaryAction', 'brief.facts[0]', 'manifest.assets[0]']);

  const release = validateContent(brief, manifest, { root, release: true });
  assert.equal(release.mode, 'release');
  assert.equal(release.outcome, 'fail');
  assert.deepEqual(fields(release.failures), ['brief.primaryAction', 'manifest.assets[0]']);
  assert.deepEqual(fields(release.warnings), ['brief.facts[0]']);
});

test('verified facts require a value and source, with false and zero accepted', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  const fact = brief.facts[0];
  brief.facts = [{ ...fact, value: 0 }, { ...fact, id: 'online-only', value: false }];
  manifest.assets[0].decorative = true;
  manifest.assets[0].alt = '';
  assert.equal(validateContent(brief, manifest, { root, release: true }).outcome, 'pass');

  brief.facts[0].value = '  ';
  brief.facts[1].source = null;
  const result = validateContent(brief, manifest, { root });
  assert.deepEqual(fields(result.failures), ['brief.facts[0].value', 'brief.facts[1].source']);
});

test('verified structured facts require at least one meaningful leaf', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  const [fact] = brief.facts;
  for (const value of [[null], { hours: null }, { details: [' ', [], {}] }]) {
    fact.value = value;
    assert.deepEqual(fields(validateContent(brief, manifest, { root }).failures), ['brief.facts[0].value']);
  }
  for (const value of [[null, [0]], { details: { preorder: false } }]) {
    fact.value = value;
    assert.equal(validateContent(brief, manifest, { root, release: true }).outcome, 'pass');
  }
});

test('verified actions require a label, destination, and source', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  Object.assign(brief.primaryAction, { label: ' ', target: null, source: '' });
  const result = validateContent(brief, manifest, { root });
  assert.deepEqual(fields(result.failures), [
    'brief.primaryAction.label', 'brief.primaryAction.target', 'brief.primaryAction.source',
  ]);
});

test('verified action destinations support Vue routes and explicit contact protocols', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  for (const target of ['#contact', '/contact', '../contact', 'contact?order=1', 'https://shop.example.tw/order',
    'mailto:order@bakery.test.tw', 'tel:+886-2-1234-5678', 'sms:+886912345678?body=Order']) {
    brief.primaryAction.target = target;
    const result = validateContent(brief, manifest, { root, release: true });
    assert.equal(result.outcome, 'pass', target);
    assert.deepEqual(result.warnings, [], target);
  }
  for (const target of ['JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', 'data:text/plain,order', '//host.invalid',
    '\\host.invalid', 'mailto:', 'tel:', 'sms:person', 'https://', '#', 'vbscript:hello', 'file:///tmp/order',
    'blob:https://order.vendor.tw/abc', 'myapp:', 'myapp://']) {
    brief.primaryAction.target = target;
    assert.deepEqual(fields(validateContent(brief, manifest, { root }).failures), ['brief.primaryAction.target'], target);
  }
});

test('custom app destinations require a manual verification warning in both modes', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  for (const target of ['line://ti/p/~bakery', 'bakery-app:order']) {
    brief.primaryAction.target = target;
    for (const release of [false, true]) {
      const result = validateContent(brief, manifest, { root, release });
      assert.equal(result.outcome, 'pass', target);
      assert.deepEqual(fields(result.warnings), ['brief.primaryAction.target']);
      assert.match(result.warnings[0].message, /manual/i);
    }
  }
});

test('reserved example action destinations warn in draft and block required release', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  for (const target of ['https://order.bakery.example', 'mailto:order@example.com']) {
    brief.primaryAction.target = target;
    assert.deepEqual(fields(validateContent(brief, manifest, { root }).warnings), ['brief.primaryAction.target']);
    assert.deepEqual(fields(validateContent(brief, manifest, { root, release: true }).failures), ['brief.primaryAction.target']);
  }
});

test('invalid shapes, statuses, and repeated identifiers fail a draft', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  Object.assign(brief, { locale: 12, audience: [], offer: true, voice: { traits: [' '], avoid: null, reference: 10 } });
  brief.facts.push({ ...brief.facts[0], status: 'client' });
  manifest.assets.push({ ...manifest.assets[0], status: 'draft', requiredForRelease: 'false' });
  const result = validateContent(brief, manifest, { root });
  assert.equal(result.outcome, 'fail');
  assert.deepEqual(new Set(fields(result.failures)), new Set([
    'brief.locale', 'brief.audience', 'brief.offer', 'brief.voice.traits', 'brief.voice.avoid',
    'brief.voice.reference', 'brief.facts[1].id', 'brief.facts[1].status', 'manifest.assets[1].id',
    'manifest.assets[1].status', 'manifest.assets[1].requiredForRelease',
  ]));
});

test('supplied assets require source, license and meaningful alternative text unless decorative', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  const asset = manifest.assets[0];
  Object.assign(asset, { source: null, license: '  ', alt: 'hero.jpg' });
  const result = validateContent(brief, manifest, { root });
  assert.deepEqual(fields(result.failures), [
    'manifest.assets[0].source', 'manifest.assets[0].license', 'manifest.assets[0].alt',
  ]);

  Object.assign(asset, { localPath: null, status: 'licensed', source: 'Library', license: 'Example license', alt: 'Bread on a plate' });
  assert.deepEqual(fields(validateContent(brief, manifest, { root }).failures), ['manifest.assets[0].localPath']);
});

test('alternative text can describe an image containing a filename', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  const [asset] = manifest.assets;
  for (const alt of ['File picker with the selected file logo.svg', '檔案選擇器顯示已選取的檔案為logo.svg']) {
    asset.alt = alt;
    assert.equal(validateContent(brief, manifest, { root, release: true }).outcome, 'pass');
  }
  for (const alt of ['logo.svg', './images/logo.svg', 'https://vendor.tw/logo.svg']) {
    asset.alt = alt;
    assert.deepEqual(fields(validateContent(brief, manifest, { root }).failures), ['manifest.assets[0].alt']);
  }
  mkdirSync(join(root, '照片'));
  writeFileSync(join(root, '照片', '麵包.jpg'), 'Fixture');
  asset.localPath = '照片/麵包.jpg';
  for (const alt of ['照片/麵包.jpg', '麵包.jpg']) {
    asset.alt = alt;
    assert.deepEqual(fields(validateContent(brief, manifest, { root }).failures), ['manifest.assets[0].alt']);
  }
});

test('supplied decorative assets require an explicitly empty alt string', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  const [asset] = manifest.assets;
  asset.decorative = true;
  for (const alt of [null, ' ', 'Bread on a plate']) {
    asset.alt = alt;
    assert.deepEqual(fields(validateContent(brief, manifest, { root }).failures), ['manifest.assets[0].alt']);
  }
  asset.alt = '';
  assert.equal(validateContent(brief, manifest, { root, release: true }).outcome, 'pass');
});

test('draft facts/actions and stand-in assets fail release when required', (t) => {
  const { brief, manifest, root } = confirmed(fixture(t));
  brief.primaryAction.status = 'draft';
  brief.facts[0].status = 'draft';
  brief.facts[0].requiredForRelease = true;
  manifest.assets[0].status = 'stand-in';
  const draft = validateContent(brief, manifest, { root });
  const release = validateContent(brief, manifest, { root, release: true });
  assert.equal(draft.outcome, 'pass');
  assert.deepEqual(fields(draft.warnings), ['brief.primaryAction', 'brief.facts[0]', 'manifest.assets[0]']);
  assert.deepEqual(fields(release.failures), fields(draft.warnings));
  manifest.assets[0].requiredForRelease = false;
  assert.deepEqual(fields(validateContent(brief, manifest, { root, release: true }).warnings), ['manifest.assets[0]']);
});

test('assets must be regular files inside the root, including after resolving symlinks', (t) => {
  const { directory, brief, manifest, root } = confirmed(fixture(t));
  const outside = join(directory, 'outside.jpg');
  writeFileSync(outside, 'Outside');
  mkdirSync(join(root, 'folder'));
  symlinkSync(outside, join(root, 'escape.jpg'));
  symlinkSync('hero.jpg', join(root, 'inside.jpg'));
  const asset = manifest.assets[0];
  for (const path of ['missing.jpg', 'folder', '../outside.jpg', outside, 'escape.jpg']) {
    asset.localPath = path;
    assert.deepEqual(fields(validateContent(brief, manifest, { root }).failures), ['manifest.assets[0].localPath'], path);
  }
  asset.localPath = 'inside.jpg';
  assert.equal(validateContent(brief, manifest, { root }).outcome, 'pass');
});

test('CLI separates draft, release, invalid records, and setup errors', (t) => {
  const { root, brief, manifest } = fixture(t);
  writeFileSync(join(root, 'brief.json'), JSON.stringify(brief));
  writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(join(root, 'bad.json'), '{');
  writeFileSync(join(root, 'wrong-shape.json'), '[]');

  function run(...args) {
    return spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' });
  }

  const args = ['brief.json', 'manifest.json'];
  const draft = run(...args);
  assert.equal(draft.status, 0, draft.stderr);
  assert.match(draft.stdout, /WARN.*brief.primaryAction/);
  const release = run(...args, '--release', '--json', '--root', root);
  assert.equal(release.status, 1, release.stderr);
  assert.deepEqual(fields(JSON.parse(release.stdout).failures), ['brief.primaryAction', 'manifest.assets[0]']);
  assert.equal(run('wrong-shape.json', 'manifest.json').status, 1);

  for (const input of [[], ['brief.json'], [...args, '--unknown'], [...args, '--root'], [...args, '--json', '--json'],
    [...args, '--root', 'missing'], [...args, '--root', 'hero.jpg'], ['bad.json', 'manifest.json'], ['missing.json', 'manifest.json']]) {
    const result = run(...input);
    assert.equal(result.status, 2, `${input.join(' ')}\n${result.stderr}`);
    assert.notEqual(result.stderr, '');
  }
});
