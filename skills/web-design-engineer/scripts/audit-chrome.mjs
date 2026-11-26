import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function findChrome(explicit) {
  const names = process.platform === 'win32' ? ['chrome.exe', 'msedge.exe'] :
    ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'];
  const candidates = explicit ? [resolve(explicit)] : [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ...(process.env.PATH ?? '').split(delimiter).filter(Boolean).flatMap(folder => names.map(name => join(folder, name))),
    ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].filter(key => process.env[key]).flatMap(key => [
      join(process.env[key], 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env[key], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ]),
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {}
  }
  throw Error(explicit ? `Chrome executable is unavailable at ${explicit}.` :
    'No installed Chrome or Chromium executable was found. Use --chrome to supply its path.');
}

export async function waitFor(probe, timeout, description, signal) {
  const deadline = performance.now() + timeout;
  do {
    signal.throwIfAborted();
    const result = await probe();
    if (result) return result;
    await delay(50, undefined, { signal });
  } while (performance.now() < deadline);
  throw Error(`Timed out waiting for ${description}.`);
}

class DevTools {
  constructor(socket) {
    this.socket = socket;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Set();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id === undefined) {
        for (const listener of this.listeners) listener(message);
        return;
      }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      if (message.error) pending.reject(Error(`${pending.method}: ${message.error.message}`));
      else pending.resolve(message.result);
    });
    socket.addEventListener('close', () => {
      this.finishPending(Error('Chrome closed the DevTools connection.'));
    });
  }

  finishPending(error) {
    for (const pending of this.pending.values()) pending.reject(error);
  }

  send(method, params = {}, sessionId, timeout = 5000) {
    if (this.socket.readyState !== WebSocket.OPEN) return Promise.reject(Error('Chrome DevTools is disconnected.'));
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const settle = callback => value => {
        clearTimeout(timer);
        this.pending.delete(id);
        callback(value);
      };
      const timer = setTimeout(() => this.pending.get(id)?.reject(Error(`${method} timed out.`)), timeout);
      this.pending.set(id, { method, resolve: settle(resolve), reject: settle(reject) });
      try {
        this.socket.send(JSON.stringify({ id, method, params, sessionId }));
      } catch (error) {
        this.pending.get(id)?.reject(error);
      }
    });
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

async function connect(address, signal) {
  const socket = new WebSocket(address);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
  try {
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true, signal: deadline });
      socket.addEventListener('error', () => reject(Error('Could not connect to Chrome DevTools.')), { once: true, signal: deadline });
      deadline.addEventListener('abort', () => reject(Error('Chrome DevTools connection was interrupted or timed out.')), { once: true });
      if (deadline.aborted) reject(deadline.reason);
    });
    return new DevTools(socket);
  } catch (error) {
    socket.close();
    throw error;
  }
}

export async function launchChrome(executable, { signal, proxyPort }) {
  const profile = await mkdtemp(join(tmpdir(), 'web-design-audit-'));
  let child;
  let devTools;
  let cleanup;
  const grouped = process.platform !== 'win32';
  const kill = name => {
    if (!child?.pid) return;
    try {
      if (grouped) process.kill(-child.pid, name);
      else if (child.exitCode === null && child.signalCode === null) child.kill(name);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  };
  const interrupt = () => kill('SIGTERM');
  const close = () => cleanup ??= (async () => {
    signal.removeEventListener('abort', interrupt);
    try {
      if (devTools) {
        try { await devTools.send('Browser.close', {}, undefined, 1000); } catch {}
        devTools.socket.close();
      }
      if (child) {
        kill('SIGTERM');
        await Promise.race([exited, delay(1200, undefined, { ref: false })]);
        if (child.exitCode === null && child.signalCode === null && child.pid) {
          kill('SIGKILL');
          await Promise.race([exited, delay(1200, undefined, { ref: false })]);
        }
      }
    } finally {
      await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    }
  })();
  let exited;
  try {
    signal.throwIfAborted();
    const proxy = proxyPort ? [
      `--proxy-server=http://127.0.0.1:${proxyPort}`,
      '--proxy-bypass-list=<-loopback>;localhost;127.0.0.0/8;[::1]',
    ] : [];
    child = spawn(executable, [
      '--headless=new', '--disable-background-networking', '--disable-breakpad', '--disable-crash-reporter',
      '--disable-component-update', '--disable-default-apps', '--disable-sync', '--no-first-run',
      '--no-default-browser-check', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', `--user-data-dir=${profile}`, ...proxy, 'about:blank',
    ], { detached: grouped, stdio: ['ignore', 'ignore', 'pipe'] });
    let startupError;
    let stderr = '';
    exited = new Promise(resolve => {
      child.once('exit', resolve);
      child.once('error', error => {
        startupError = error;
        resolve();
      });
    });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-1600); });
    signal.addEventListener('abort', interrupt, { once: true });
    const address = await waitFor(async () => {
      if (startupError) throw Error(`Could not start Chrome. ${startupError.message}`);
      if (child.exitCode !== null || child.signalCode !== null) throw Error(`Chrome exited during startup. ${stderr.trim()}`);
      try {
        const [port, path] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).trim().split('\n');
        if (/^\d+$/.test(port) && /^\/devtools\/browser\/[a-z0-9-]+$/i.test(path)) return `ws://127.0.0.1:${port}${path}`;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      return null;
    }, 8000, 'Chrome DevTools startup', signal);
    devTools = await connect(address, signal);
    return { devTools, close };
  } catch (error) {
    await close();
    throw error;
  }
}
