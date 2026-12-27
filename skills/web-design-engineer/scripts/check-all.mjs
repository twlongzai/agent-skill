#!/usr/bin/env node
// Run the complete maintenance suite from either a checkout or an installed skill.
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { findChrome } from './audit-chrome.mjs';

const usage = `Usage: node scripts/check-all.mjs [--chrome <path>] [--no-install]

Run examples, content tests, Chrome browser fixtures and both Playwright engines.
Requires Node.js 22+ and Chrome, Edge or Chromium. By default npm prepares
Playwright 1.61.1 in a temporary folder and caches the matching browsers.
--no-install uses the current directory's Playwright and existing browsers.
Missing, skipped or failing tests return a nonzero exit status.`;

function countPassed(output, examples) {
  if (examples) {
    const passed = output.match(/^PASS /gm)?.length ?? 0;
    if (passed !== Number(output.match(/^(\d+) behavioral checks passed\./m)?.[1])) {
      throw Error('Incomplete example results.');
    }
    return passed;
  }
  // Count leaf tests from the TAP summary. The two Playwright suites also emit "ok" lines.
  const counts = Object.fromEntries([...output.matchAll(/^# (\w+) (\d+)$/gm)].map(([, key, n]) => [key, Number(n)]));
  if (counts.tests !== counts.pass || ['fail', 'cancelled', 'skipped', 'todo'].some(key => counts[key] !== 0)) {
    throw Error('Missing, failed, cancelled, skipped or pending tests.');
  }
  return counts.pass;
}

function runSuite(name, script, minimum, { cwd, args = [], examples = false, mobile = false } = {}) {
  console.log(`Running ${name} ...`);
  const path = fileURLToPath(new URL(script, import.meta.url));
  const flags = examples ? [] : ['--test-reporter=tap'];
  const result = spawnSync(process.execPath, [...flags, path, ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error(`Process ended with ${result.signal ?? 'exit ' + result.status}.`);
    const passed = countPassed(result.stdout, examples);
    if (!(passed >= minimum)) throw Error(`Expected at least ${minimum} passes, observed ${passed ?? 'no count'}.`);
    if (mobile) {
      const plans = new Map([...result.stdout.matchAll(/^\s+1\.\.(\d+)\r?\nok \d+ - (chromium|webkit) \/ /gm)]
        .map(([, n, engine]) => [engine, Number(n)]));
      for (const engine of ['chromium', 'webkit']) {
        if (!(plans.get(engine) >= 7)) throw Error(`Missing or incomplete ${engine} suite.`);
        console.log(`  ${engine} passed ${plans.get(engine)}`);
      }
    }
    console.log(`PASS ${name} (${passed})`);
    return passed;
  } catch (error) {
    if (result.stdout) process.stderr.write(result.stdout);
    throw Error(`${name} failed. ${error.message}`);
  }
}

function runBrowserChecks(noInstall) {
  const run = cwd => runSuite('Page review', 'check-review.mjs', 3, { cwd }) +
    runSuite('Playwright', 'check-mobile.mjs', 14, { cwd, mobile: true });
  if (noInstall) return run(process.cwd());
  const cwd = mkdtempSync(join(tmpdir(), 'web-design-checks-'));
  try {
    console.log('Preparing Playwright 1.61.1 and matching browser binaries ...');
    // Fixed command, no user-supplied shell arguments. Keep npm files outside the checkout.
    execSync('npm install --prefix . --no-save --no-audit --no-fund --ignore-scripts --prefer-offline playwright@1.61.1',
      { cwd, stdio: 'inherit' });
    execFileSync(process.execPath, ['node_modules/playwright/cli.js', 'install', '--only-shell', 'chromium', 'webkit'], {
      cwd, stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_GC: '1' },
    });
    return run(cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    chrome: { type: 'string' }, 'no-install': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) return console.log(usage);
  if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Use Node.js 22 or later.');
  if (values.chrome !== undefined && !values.chrome.trim()) throw Error('--chrome needs an executable path.');
  const chrome = await findChrome(values.chrome);
  let total = runSuite('Examples', 'check-examples.mjs', 18, { examples: true });
  total += runSuite('Content', 'check-content.test.mjs', 15);
  total += runSuite('Chrome audit', 'check-audit.mjs', 11, { args: ['--browser', '--chrome', chrome] });
  total += runBrowserChecks(values['no-install']);
  console.log(`PASS web-design-engineer — ${total}/${total} tests passed, 0 skipped.`);
}

main().catch(error => {
  console.error(`FAIL web-design-engineer — ${error.message}`);
  process.exitCode = 1;
});
