import { readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve, sep, win32 } from 'node:path';
import { pathToFileURL } from 'node:url';

const contentStatuses = ['verified', 'draft', 'missing'];
const assetStatuses = ['client', 'licensed', 'stand-in', 'missing'];
const unresolvedStatuses = ['draft', 'missing', 'stand-in'];
const usage = 'Usage: node scripts/check-content.mjs <brief.json> <manifest.json> [--root <directory>] [--release] [--json]';

function nonemptyText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isLocale(value) {
  if (!nonemptyText(value)) return false;
  try {
    return Intl.getCanonicalLocales(value).length === 1;
  } catch {
    return false;
  }
}

function hasFactValue(value) {
  if (Array.isArray(value) || isRecord(value)) return Object.values(value).some(hasFactValue);
  return nonemptyText(value) || Number.isFinite(value) || typeof value === 'boolean';
}

function actionDestination(target) {
  const text = target.trim();
  if (/[\u0000-\u0020\u007f\\]/u.test(target) || text.startsWith('//') || text === '#') return null;

  try {
    const url = new URL(text, 'https://relative.invalid/');
    if (!/^[a-z][a-z\d+.-]*:/iu.test(text)) return { hosts: [] };
    if (['http:', 'https:'].includes(url.protocol)) {
      return /^https?:\/\/[^/]/iu.test(text) ? { hosts: [url.hostname] } : null;
    }
    if (['tel:', 'sms:'].includes(url.protocol)) return /\d/u.test(url.pathname) ? { hosts: [] } : null;
    if (url.protocol === 'mailto:') {
      const addresses = decodeURIComponent(url.pathname).split(',');
      if (!addresses.every((address) => /^[^@\s]+@[^@\s]+$/u.test(address))) return null;
      return { hosts: addresses.map((address) => address.split('@')[1]) };
    }
    if (['javascript:', 'data:', 'vbscript:', 'file:', 'blob:'].includes(url.protocol)) return null;
    if (/%(?![\da-f]{2})/iu.test(text)) return null;
    if (url.hostname || /[^/]/u.test(url.pathname) || url.search || url.hash) return { hosts: [], custom: true };
  } catch {
    // The URL or its encoded destination cannot be parsed.
  }
  return null;
}

function isExampleHost(value) {
  const host = value.toLowerCase().replace(/\.$/u, '');
  return /(?:^|\.)(?:example|example\.(?:com|net|org))$/u.test(host);
}

function isMeaningfulAlt(value, localPath) {
  if (!nonemptyText(value)) return false;
  const text = value.trim().toLowerCase();
  const generic = /^(?:\[?\s*(?:image|photo|picture|placeholder|todo|tbd|圖片|照片|圖像|佔位圖|待補)\s*\]?)$/u;
  const barePath = /^(?:(?:[a-z]:|\.{1,2})?[\\/][a-z\d._\\/-]*|[a-z\d._\\/-]+\.(?:avif|gif|jpe?g|png|svg|webp))$/u;
  return /[\p{L}\p{N}]/u.test(text) && !generic.test(text) &&
    text !== localPath.toLowerCase() && text !== basename(localPath).toLowerCase() &&
    !barePath.test(text) && !/^[a-z][a-z\d+.-]*:\/\/\S+$/u.test(text);
}

function isUnderRoot(root, path) {
  const pathFromRoot = relative(root, path);
  return pathFromRoot !== '..' && !pathFromRoot.startsWith(`..${sep}`) && !isAbsolute(pathFromRoot);
}

function assetPathIssue(root, localPath) {
  if (isAbsolute(localPath) || win32.isAbsolute(localPath) || /^[a-z]:/iu.test(localPath) ||
      localPath.split(/[\\/]/u).includes('..') || localPath.includes('\0')) {
    return 'Use a relative file path inside the asset root without parent traversal.';
  }

  try {
    const path = realpathSync(resolve(root, localPath));
    if (!isUnderRoot(root, path)) return 'The resolved file path leaves the asset root.';
    if (!statSync(path).isFile()) return 'The asset path must point to a regular file.';
  } catch {
    return 'The asset file is missing or inaccessible.';
  }
  return null;
}

export function validateContent(brief, manifest, { root = process.cwd(), release = false } = {}) {
  const assetRoot = realpathSync(root);
  if (!statSync(assetRoot).isDirectory()) throw new Error(`Asset root is not a directory: ${root}`);

  const warnings = [];
  const failures = [];

  function fail(field, message) {
    failures.push({ field, message });
  }

  function unresolved(field, message, required) {
    const issues = release && required === true ? failures : warnings;
    issues.push({ field, message });
  }

  function validateText(value, field, required = false) {
    if (required ? !nonemptyText(value) : value !== null && typeof value !== 'string') {
      fail(field, required ? 'Expected nonempty text.' : 'Expected text or null.');
    }
  }

  function validateHeader(value, field) {
    if (!isRecord(value)) {
      fail(field, 'Expected a JSON object.');
      return false;
    }
    if (value.schemaVersion !== 1) fail(`${field}.schemaVersion`, 'Expected schemaVersion 1.');
    return true;
  }

  function validateStatus(record, field, statuses) {
    if (typeof record.requiredForRelease !== 'boolean') {
      fail(`${field}.requiredForRelease`, 'Expected a boolean.');
    }
    if (!statuses.includes(record.status)) {
      fail(`${field}.status`, `Expected one of ${statuses.join(', ')}.`);
      return;
    }
    if (unresolvedStatuses.includes(record.status)) {
      unresolved(field, `Status is ${record.status}.`, record.requiredForRelease);
    }
  }

  function validateRecords(records, field, validate) {
    if (!Array.isArray(records)) {
      fail(field, 'Expected an array of records.');
      return;
    }
    const ids = new Set();
    records.forEach((record, index) => {
      const path = `${field}[${index}]`;
      if (!isRecord(record)) {
        fail(path, 'Expected a JSON object.');
        return;
      }
      if (!nonemptyText(record.id)) {
        fail(`${path}.id`, 'Expected a nonempty identifier.');
      } else {
        const id = record.id.trim();
        if (ids.has(id)) fail(`${path}.id`, 'Duplicate identifier.');
        ids.add(id);
      }
      validate(record, path);
    });
  }

  function validateAction(action) {
    const field = 'brief.primaryAction';
    if (!isRecord(action)) {
      fail(field, 'Expected a JSON object.');
      return;
    }
    validateStatus(action, field, contentStatuses);
    for (const key of ['label', 'target', 'source']) {
      validateText(action[key], `${field}.${key}`, action.status === 'verified');
    }
    if (nonemptyText(action.target)) {
      const destination = actionDestination(action.target);
      if (!destination) {
        fail(`${field}.target`, 'Use a relative path, named anchor, or valid contact or app destination.');
      } else if (destination.custom) {
        warnings.push({ field: `${field}.target`, message: 'Custom app destinations require manual verification.' });
      } else if (destination.hosts.some(isExampleHost)) {
        unresolved(`${field}.target`, 'Reserved example domains are placeholders for a real contact destination.',
          action.requiredForRelease);
      }
    }
  }

  function validateVoice(voice) {
    if (!isRecord(voice)) {
      fail('brief.voice', 'Expected a JSON object.');
      return;
    }
    for (const key of ['traits', 'avoid']) {
      if (!Array.isArray(voice[key]) || !voice[key].every(nonemptyText)) {
        fail(`brief.voice.${key}`, 'Expected an array of nonempty strings.');
      }
    }
    validateText(voice.reference, 'brief.voice.reference');
  }

  function validateFact(fact, field) {
    validateStatus(fact, field, contentStatuses);
    if (fact.status === 'verified' && !hasFactValue(fact.value)) {
      fail(`${field}.value`, 'Expected a nonempty value for a verified fact.');
    } else if (!Object.hasOwn(fact, 'value')) {
      fail(`${field}.value`, 'Expected a value or null.');
    }
    validateText(fact.source, `${field}.source`, fact.status === 'verified');
  }

  function validateAsset(asset, field) {
    validateStatus(asset, field, assetStatuses);
    const supplied = nonemptyText(asset.localPath);
    const fileRequired = ['client', 'licensed', 'stand-in'].includes(asset.status);
    validateText(asset.role, `${field}.role`, fileRequired);
    validateText(asset.localPath, `${field}.localPath`, fileRequired);
    if (supplied) {
      const issue = assetPathIssue(assetRoot, asset.localPath);
      if (issue) fail(`${field}.localPath`, issue);
    }
    validateText(asset.source, `${field}.source`, supplied);
    validateText(asset.license, `${field}.license`, supplied);
    validateText(asset.credit, `${field}.credit`);
    if (typeof asset.decorative !== 'boolean') fail(`${field}.decorative`, 'Expected a boolean.');
    if (supplied && asset.decorative === true) {
      if (asset.alt !== '') fail(`${field}.alt`, 'Use an empty alt string for a decorative image.');
    } else if (supplied && asset.decorative === false) {
      if (!isMeaningfulAlt(asset.alt, asset.localPath)) fail(`${field}.alt`, 'Describe the image using meaningful alternative text.');
    } else {
      validateText(asset.alt, `${field}.alt`);
    }
  }

  if (validateHeader(brief, 'brief')) {
    if (!isLocale(brief.locale)) fail('brief.locale', 'Expected a BCP 47 locale such as zh-Hant.');
    validateText(brief.audience, 'brief.audience');
    validateText(brief.offer, 'brief.offer');
    validateAction(brief.primaryAction);
    validateVoice(brief.voice);
    validateRecords(brief.facts, 'brief.facts', validateFact);
  }
  if (validateHeader(manifest, 'manifest')) {
    validateRecords(manifest.assets, 'manifest.assets', validateAsset);
  }

  return {
    mode: release ? 'release' : 'draft',
    outcome: failures.length ? 'fail' : 'pass',
    warnings,
    failures,
  };
}

function parseArgs(args) {
  const files = [];
  const flags = new Set();
  let root = process.cwd();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg.startsWith('-')) {
      files.push(arg);
      continue;
    }
    if (!['--root', '--release', '--json'].includes(arg)) throw new Error(`Unknown flag: ${arg}`);
    if (flags.has(arg)) throw new Error(`Repeated flag: ${arg}`);
    flags.add(arg);
    if (arg === '--root') {
      root = args[index + 1];
      if (!root || root.startsWith('-')) throw new Error('--root requires a directory.');
      index += 1;
    }
  }
  if (files.length !== 2) throw new Error('Expected a brief and manifest JSON file.');
  return { files, root, release: flags.has('--release'), json: flags.has('--json') };
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to read JSON from ${file}: ${error.message}`);
  }
}

function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage);
    console.log('Draft mode reports unresolved records as warnings. Release mode fails unresolved records marked requiredForRelease.');
    console.log('Exit codes: 0 no validation failures, 1 validation failures, 2 CLI, JSON, or setup error.');
    return 0;
  }

  let config;
  try {
    config = parseArgs(args);
  } catch (error) {
    console.error(error.message);
    console.error(usage);
    return 2;
  }

  let report;
  try {
    const [brief, manifest] = config.files.map(readJson);
    report = validateContent(brief, manifest, config);
  } catch (error) {
    console.error(error.message);
    return 2;
  }

  if (config.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const { field, message } of report.warnings) console.log(`WARN ${field}: ${message}`);
    for (const { field, message } of report.failures) console.log(`FAIL ${field}: ${message}`);
    console.log(`${report.outcome.toUpperCase()} (${report.mode}): ${report.warnings.length} warning(s), ${report.failures.length} failure(s).`);
  }
  return report.outcome === 'fail' ? 1 : 0;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2));
}
