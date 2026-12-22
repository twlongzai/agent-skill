#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { findChrome, launchChrome } from './audit-chrome.mjs';
import { probeViewport } from './audit-probes.mjs';

const defaults = '1440x900,768x1024,390x844,320x640';
const maxScreenshotPixels = 24_000_000;
const help = `Usage: node scripts/audit-ui.mjs <file-or-local-url> [options]

  --root <directory>    Static site root for file input (default: the file's directory).
  --sizes <WxH,...>      CSS viewport sizes (default: ${defaults}).
                        Up to 12 distinct sizes, with each dimension from 1 to 4096.
  --mobile              Emulate mobile metrics and touch in desktop Chromium.
  --dpr <ratio>         Device pixel ratio for --mobile only (1 to 4, default 2).
                        Each scaled screenshot is limited to 24 million pixels.
  --require-visible <selector>
                        Wait up to 5 seconds after initial settling for a CSS match.
  --fail-on-api-error   Fail on observed Fetch or XHR errors instead of warning.
  --out <directory>     Write viewport PNGs and audit.json to this directory.
  --json                Print only the JSON report to stdout.
  --chrome <path>       Path to the installed Chrome, Chromium, or Edge executable.
  --allow-remote        Allow remote URLs and resources when network access is authorized.
  --preset marketing    Add advisory marketing composition review cues.
  --help                Print this message.

File paths and file URLs use a loopback-only static server. HTTP(S) targets and
resources must be loopback by default. Requires Node.js 22+ and an installed browser.
Probes sample the page session. Network and runtime activity in workers, pop-ups,
and other frame targets may be outside that session's coverage.

Exit 0: automated probes completed with no FAIL. Exit 1: observed FAIL findings.
Exit 2: setup, navigation, or a requested probe was incomplete. Warnings, design
advice, and the listed manual checks do not change an otherwise completed result.
`;

const manual = [
  'Visual quality, overlap and clipping within containers, reasonable content wrapping, and screenshots at all product states.',
  'Meaningful alternatives and labels, contrast, screen-reader behavior, and the content of embedded frames.',
  'Complete keyboard and touch journeys, visible and unobscured focus, modal focus behavior, validation, form outcomes, and link destinations.',
  'Full mobile device behavior and scroll- or interaction-triggered assets, motion, and lazy content.',
  'Runtime and network activity in workers, pop-ups, and cross-frame targets outside the page session. Only off-loopback requests detected by the page session mark network coverage incomplete.',
  'Field performance, Core Web Vitals, and scripted motion outside the bounded initial sample.',
];

function isLoopback(url) {
  return url.hostname === 'localhost' || url.hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(url.hostname);
}

function parse(args) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    root: { type: 'string' }, sizes: { type: 'string' }, out: { type: 'string' }, json: { type: 'boolean' },
    chrome: { type: 'string' }, 'allow-remote': { type: 'boolean' }, preset: { type: 'string' }, help: { type: 'boolean' },
    mobile: { type: 'boolean' }, dpr: { type: 'string' }, 'require-visible': { type: 'string' },
    'fail-on-api-error': { type: 'boolean' },
  } });
  if (values.help) return values;
  if (positionals.length !== 1 || !positionals[0]) throw Error('Supply exactly one file path or HTTP(S) URL. See --help.');
  for (const key of ['root', 'out', 'chrome']) {
    if (values[key] !== undefined && !values[key].trim()) throw Error(`--${key} requires a nonempty path.`);
  }
  if (values.preset !== undefined && values.preset !== 'marketing') throw Error('--preset accepts only marketing.');
  const mobile = values.mobile ?? false;
  const dpr = values.dpr === undefined ? (mobile ? 2 : 1) : Number(values.dpr);
  if (values.dpr !== undefined) {
    if (!mobile) throw Error('--dpr requires --mobile.');
    if (!/^\d+(?:\.\d+)?$/.test(values.dpr) || dpr < 1 || dpr > 4) throw Error('--dpr accepts a decimal ratio from 1 to 4.');
  }
  const requireVisible = values['require-visible']?.trim();
  if (requireVisible === '') throw Error('--require-visible requires a nonempty CSS selector.');
  const sizes = [];
  const seenSizes = new Set();
  for (const field of (values.sizes ?? defaults).split(',')) {
    const match = /^(\d{1,4})x(\d{1,4})$/.exec(field);
    if (!match) throw Error(`Invalid viewport ${JSON.stringify(field)}. Use WIDTHxHEIGHT with whole numbers.`);
    const [, w, h] = match;
    const width = Number(w);
    const height = Number(h);
    if (Math.min(width, height) < 1 || Math.max(width, height) > 4096) throw Error('Viewport dimensions must be from 1 to 4096.');
    const id = `${width}x${height}`;
    if (values.out && Math.ceil(width * dpr) * Math.ceil(height * dpr) > maxScreenshotPixels) {
      throw Error(`Screenshot at ${id} and DPR ${dpr} exceeds 24 million pixels. Reduce --sizes or --dpr.`);
    }
    if (seenSizes.has(id)) throw Error(`Duplicate viewport ${id}.`);
    seenSizes.add(id);
    sizes.push({ id, width, height });
  }
  if (sizes.length > 12) throw Error('Supply up to 12 viewports per run.');

  const input = positionals[0];
  const url = /^[a-z][a-z\d+.-]*:/i.test(input) && !/^[a-z]:[\\/]/i.test(input) ? new URL(input) : null;
  const allowRemote = values['allow-remote'] ?? false;
  if (url && !['file:', 'http:', 'https:'].includes(url.protocol)) throw Error('Use a file path, file URL, or HTTP(S) URL.');
  if (url && (url.username || url.password)) throw Error('Target URLs cannot contain embedded credentials.');
  if (url && url.protocol !== 'file:') {
    if (values.root) throw Error('--root applies only to file input.');
    if (!allowRemote && !isLoopback(url)) throw Error('Remote targets require --allow-remote and authorized network access.');
  }
  const checks = { mobile, dpr, requireVisible: requireVisible ?? null, failOnApiError: values['fail-on-api-error'] ?? false };
  return { ...values, input, url, sizes, allowRemote, checks };
}

function inside(root, path) {
  const link = relative(root, path);
  return !isAbsolute(link) && link !== '..' && !link.startsWith(`..${sep}`);
}

async function localSite(options) {
  if (options.url && options.url.protocol !== 'file:') return null;
  const path = resolve(options.url ? fileURLToPath(options.url) : options.input);
  const directory = (await stat(path)).isDirectory();
  const file = directory ? join(path, 'index.html') : path;
  const rootPath = resolve(options.root ?? (directory ? path : dirname(file)));
  const root = await realpath(rootPath);
  if (!(await stat(root)).isDirectory()) throw Error(`The selected root is not a directory: ${rootPath}`);
  const canonicalFile = await realpath(file);
  if (!inside(root, canonicalFile)) throw Error('The selected file is outside the chosen local root or resolves outside it through a symlink.');
  if (!(await stat(canonicalFile)).isFile()) throw Error('The selected target is not a regular file.');
  const routedPath = inside(rootPath, file) ? relative(rootPath, file) : relative(root, canonicalFile);
  const route = `/${routedPath.split(sep).map(encodeURIComponent).join('/')}`;
  return { root, route: route + (options.url?.search ?? '') + (options.url?.hash ?? '') };
}

const mime = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.xhtml': 'application/xhtml+xml',
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.map': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.otf': 'font/otf', '.ttf': 'font/ttf',
  '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.vtt': 'text/vtt',
}));

async function serveFile(request, response, root) {
  const reply = (status, text) => response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text);
  if (!request.url.startsWith('/') || !root) return reply(403, 'This local server does not forward requests.');
  if (!['GET', 'HEAD'].includes(request.method)) return reply(405, 'Only GET and HEAD are supported.');
  let raw;
  try { raw = decodeURIComponent(request.url.split('?')[0]); }
  catch { return reply(400, 'Invalid URL encoding.'); }
  const parts = raw.split('/').filter(Boolean);
  if (raw.includes('\\') || raw.includes('\0') || parts.includes('..')) return reply(403, 'Path is outside the site root.');

  try {
    let file = await realpath(resolve(root, ...parts));
    if (!inside(root, file)) return reply(403, 'Path is outside the site root.');
    let info = await stat(file);
    if (info.isDirectory()) {
      if (!raw.endsWith('/')) {
        const query = request.url.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
        const path = parts.map(encodeURIComponent).join('/');
        return response.writeHead(302, { Location: `/${path}/${query}` }).end();
      }
      file = await realpath(join(file, 'index.html'));
      if (!inside(root, file)) return reply(403, 'Path is outside the site root.');
      info = await stat(file);
    }
    if (!info.isFile()) return reply(404, 'File not found.');
    response.writeHead(200, {
      'Content-Type': mime.get(extname(file).toLowerCase()) ?? 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') return response.end();
    const stream = createReadStream(file);
    response.once('close', () => stream.destroy());
    stream.once('error', () => response.destroy()).pipe(response);
  } catch (error) {
    return reply(error.code === 'EACCES' ? 403 : 404, 'File not available.');
  }
}

async function loopbackServer(root) {
  const server = createServer((request, response) => {
    serveFile(request, response, root).catch(() => response.destroy());
  });
  server.on('connect', (_, socket) => {
    // The HTTP server hands off ownership of CONNECT sockets, including transport errors.
    socket.once('error', () => socket.destroy());
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n', () => socket.destroy());
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    close: () => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}

async function saveEvidence(directory, name, data) {
  const staged = join(directory, `.${name}.${randomUUID()}.tmp`);
  try {
    await writeFile(staged, data, { flag: 'wx' });
    await rename(staged, join(directory, name));
  } finally {
    await rm(staged, { force: true });
  }
}

function printReport(report, json) {
  if (json) return console.log(JSON.stringify(report, null, 2));
  console.log(`Audit ${report.status.toUpperCase()}${report.target ? ` for ${report.target}` : ''} (${report.elapsedMs}ms)`);
  if (report.options) console.log(`Requested checks ${JSON.stringify(report.options)}`);
  for (const entry of report.coverage) {
    const { performance, resources, focus, mobile, requiredVisible, apiRequests } = entry.observations ?? {};
    console.log(`${entry.viewport} ${entry.completed ? 'completed' : 'incomplete'} in ${entry.elapsedMs}ms` +
      (performance ? ` | ${resources.image.count} image and ${resources.font.count} font request(s) | layout-shift sample ${performance.layoutShift?.maxWindowScore ?? 'unavailable'} | ${focus.steps.length} Tab focus step(s)` : '') +
      (entry.screenshot ? ` | ${entry.screenshot}` : ''));
    if (mobile) console.log(`  Chromium mobile emulation | DPR ${mobile.dpr} | ${mobile.maxTouchPoints} touch point(s) | layout width ${entry.observations.layout.viewportWidth}px`);
    if (requiredVisible) console.log(`  Required element ${JSON.stringify(requiredVisible)}`);
    if (apiRequests !== undefined) console.log(`  Observed ${apiRequests} Fetch/XHR request(s)`);
  }
  for (const { severity, viewport, checkId, selector, message } of report.findings) {
    console.log(`${severity} ${[viewport, checkId, selector].filter(Boolean).join(' ')} | ${message}`);
  }
  console.log('Still unverified');
  for (const message of report.unverified) console.log(`- ${message}`);
}

async function main(args) {
  const started = performance.now();
  const controller = new AbortController();
  const interrupt = name => controller.abort(Error(`Audit interrupted by ${name}.`));
  const signals = ['SIGINT', 'SIGTERM'];
  const handlers = signals.map(name => () => interrupt(name));
  signals.forEach((name, index) => process.once(name, handlers[index]));
  const report = { status: 'unverified', target: null, findings: [], coverage: [], unverified: [...manual], elapsedMs: 0 };
  const issue = (error, viewport = null) => report.findings.push({
    checkId: 'audit-incomplete', severity: 'ERROR', viewport, selector: null, message: error.message ?? String(error),
  });
  let options;
  let output;
  let server;
  let browser;
  try {
    options = parse(args);
    if (options.help) {
      console.log(help);
      return 0;
    }
    const { mobile, requireVisible, failOnApiError } = options.checks;
    if (mobile || requireVisible || failOnApiError) report.options = options.checks;
    report.target = options.url && options.url.protocol !== 'file:' ? `${options.url.origin}${options.url.pathname}` : options.input;
    if (Number(process.versions.node.split('.')[0]) < 22 || typeof WebSocket !== 'function') throw Error('Use Node.js 22+ with built-in WebSocket support.');
    if (options.out) {
      output = resolve(options.out);
      await mkdir(output, { recursive: true });
    }
    const site = await localSite(options);
    const executable = await findChrome(options.chrome);
    if (site || !options.allowRemote) server = await loopbackServer(site?.root);
    const target = site ? `http://127.0.0.1:${server.port}${site.route}` : options.url.href;
    browser = await launchChrome(executable, { signal: controller.signal, proxyPort: options.allowRemote ? null : server.port });

    for (const size of options.sizes) {
      controller.signal.throwIfAborted();
      const viewportStart = performance.now();
      const viewport = size.id;
      const detail = { viewport, completed: false, finalUrl: null, elapsedMs: 0, observations: null, screenshot: null };
      report.coverage.push(detail);
      try {
        const result = await probeViewport(browser.devTools, target, size, {
          signal: controller.signal, preset: options.preset, screenshot: Boolean(output), allowRemote: options.allowRemote, isLoopback,
          ...options.checks,
        });
        detail.finalUrl = result.finalUrl;
        detail.observations = result.observations;
        for (const finding of result.findings) report.findings.push({ ...finding, viewport });
        for (const message of result.issues) issue(message, viewport);
        if (output) {
          await saveEvidence(output, `${viewport}.png`, result.image);
          detail.screenshot = `${viewport}.png`;
        }
        detail.completed = result.issues.length === 0;
      } catch (error) {
        issue(error, viewport);
      } finally {
        detail.elapsedMs = Math.round(performance.now() - viewportStart);
      }
    }
  } catch (error) {
    issue(error);
  } finally {
    try { await browser?.close(); } catch (error) { issue(error); }
    try { await server?.close(); } catch (error) { issue(error); }
    signals.forEach((name, index) => process.removeListener(name, handlers[index]));
  }

  function finish() {
    report.status = report.findings.some(finding => finding.severity === 'ERROR') ? 'unverified' :
      report.findings.some(finding => finding.severity === 'FAIL') ? 'fail' : 'pass';
    report.elapsedMs = Math.round(performance.now() - started);
  }
  finish();
  if (output) {
    try { await saveEvidence(output, 'audit.json', `${JSON.stringify(report, null, 2)}\n`); }
    catch (error) { issue(error); finish(); }
  }
  printReport(report, options?.json ?? args.some(arg => arg === '--json' || arg === '--json=true'));
  return { pass: 0, fail: 1, unverified: 2 }[report.status];
}

process.exitCode = await main(process.argv.slice(2));
