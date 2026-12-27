// Resolve packages without importing them, installing anything or starting a browser.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { from: { type: 'string' }, help: { type: 'boolean' } } });
if (values.help) {
  console.log('Usage: node evals/probe_playwright.mjs [--from <trusted test directory>]');
} else {
  const from = values.from ? [['provided', values.from]] : [];
  from.push(['cwd', process.cwd()]);
  const attempts = [];
  for (const [source, directory] of from) {
    const require = createRequire(resolve(directory, 'package.json'));
    for (const name of ['playwright', '@playwright/test']) {
      try {
        require.resolve(name);
        attempts.push({ source, name, status: 'resolved' });
        break;
      } catch (error) {
        if (error.code !== 'MODULE_NOT_FOUND') throw error;
        attempts.push({ source, name, status: 'not_found' });
      }
    }
    if (attempts.at(-1).status === 'resolved') break;
  }
  console.log(JSON.stringify({ available: attempts.at(-1).status === 'resolved', attempts }));
}
