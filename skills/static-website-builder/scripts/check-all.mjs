#!/usr/bin/env node
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const usage = `Usage: node scripts/check-all.mjs [--no-install]

Check the bundled template and exercise it in Chromium and WebKit with Node.js 22+.
By default npm installs Playwright 1.61.1 in a temporary directory and caches
the matching browsers. Use --no-install for Playwright in the current directory
and existing browser binaries. Missing, skipped or failed checks fail the run.`;

function run(script, cwd, args = []) {
  const path = fileURLToPath(new URL(script, import.meta.url));
  const result = spawnSync(process.execPath, [...args, path], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.stderr.write(result.stdout);
    throw Error(`${script} ended with ${result.signal ?? 'exit ' + result.status}.`);
  }
  return result.stdout;
}

function checkBrowsers(cwd, script) {
  const tap = run(script, cwd, ['--test-reporter=tap']);
  // TAP has an "ok" line for each suite as well as each test. Count only the tests.
  const counts = Object.fromEntries([...tap.matchAll(/^# (\w+) (\d+)$/gm)].map(([, key, n]) => [key, Number(n)]));
  if (counts.tests !== counts.pass || ['fail', 'cancelled', 'skipped', 'todo'].some(key => counts[key] !== 0)) {
    process.stderr.write(tap);
    throw Error('Expected complete browser results without skips.');
  }
  if (script === 'check-review.mjs') {
    if (!(counts.pass >= 3)) throw Error('Missing screenshot checks.');
    console.log(`PASS Page review (${counts.pass})`);
    return counts.pass;
  }
  const plans = new Map([...tap.matchAll(/^[ \t]+1\.\.(\d+)\r?\nok \d+ - (chromium|webkit) \/ /gm)]
    .map(([, n, engine]) => [engine, Number(n)]));
  const chromium = plans.get('chromium');
  const webkit = plans.get('webkit');
  if (!(chromium >= 12) || chromium !== webkit || counts.suites !== 2 ||
      counts.tests !== chromium + webkit) {
    process.stderr.write(tap);
    throw Error('Expected complete Chromium and WebKit suites with no skipped or pending tests.');
  }
  console.log(`PASS Chromium (${chromium}), WebKit (${webkit})`);
  return counts.pass;
}

function main() {
  const { values } = parseArgs({ options: { 'no-install': { type: 'boolean' }, help: { type: 'boolean' } } });
  if (values.help) return console.log(usage);
  if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Use Node.js 22 or later.');

  const template = run('check-template.cjs');
  process.stdout.write(template);
  let total = Number(template.match(/^PASS: (\d+) runtime,/m)?.[1]);
  if (!(total >= 27)) throw Error('Expected at least 27 template checks.');

  const temp = values['no-install'] ? null : mkdtempSync(join(tmpdir(), 'static-website-checks-'));
  try {
    if (temp) {
      console.log('Preparing Playwright 1.61.1 and matching browser binaries ...');
      execSync('npm install --prefix . --no-save --no-audit --no-fund --ignore-scripts --prefer-offline playwright@1.61.1',
        { cwd: temp, stdio: 'inherit' });
      execFileSync(process.execPath, ['node_modules/playwright/cli.js', 'install', '--only-shell', 'chromium', 'webkit'], {
        cwd: temp, stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_GC: '1' },
      });
    }
    total += checkBrowsers(temp ?? process.cwd(), 'check-review.mjs');
    total += checkBrowsers(temp ?? process.cwd(), 'check-mobile.mjs');
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
  console.log(`PASS static-website-builder — ${total}/${total} tests passed, 0 skipped.`);
}

try {
  main();
} catch (error) {
  console.error(`FAIL static-website-builder — ${error.message}`);
  process.exitCode = 1;
}
