import { setTimeout as delay } from 'node:timers/promises';
import { waitFor } from './audit-chrome.mjs';

const limits = { initialSampleMs: 400, visibleMs: 5000, tabPresses: 12, navigationMs: 8000, viewportMs: 20000 };

// These functions run inside the browser's isolated world.
function selectorFor(element) {
  if (!element?.localName) return null;
  if (element.id && document.getElementById(element.id) === element) return `#${CSS.escape(element.id)}`;
  const parts = [];
  for (let node = element; node && parts.length < 4; node = node.parentElement) {
    if (node.id && document.getElementById(node.id) === node) {
      parts.unshift(`#${CSS.escape(node.id)}`);
      break;
    }
    const siblings = [...(node.parentElement?.children ?? [])].filter(child => child.localName === node.localName);
    const position = siblings.length > 1 ? `:nth-of-type(${siblings.indexOf(node) + 1})` : '';
    parts.unshift(CSS.escape(node.localName) + position);
  }
  const selector = parts.join(' > ');
  return document.querySelectorAll(selector).length === 1 ? selector : null;
}

function isRendered(element) {
  const bounds = element.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0 && element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
}

function hasVisibleMatch(selector, visible) {
  let matches;
  try { matches = document.querySelectorAll(selector); }
  catch (error) {
    if (error.name === 'SyntaxError') return null;
    throw error;
  }
  return Array.from(matches).some(visible);
}

function inspectEmulation() {
  return {
    dpr: devicePixelRatio,
    maxTouchPoints: navigator.maxTouchPoints,
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    hover: matchMedia('(hover: hover)').matches,
    viewportMeta: document.querySelector('meta[name="viewport" i]')?.content ?? null,
    visualViewportWidth: visualViewport?.width ?? null,
  };
}

async function inspectDocument(selector, visible, marketing) {
  const findings = [];
  const add = (checkId, severity, element, message) => findings.push({ checkId, severity, selector: selector(element), message });
  const viewportWidth = document.documentElement.clientWidth;
  const scrollWidth = document.scrollingElement.scrollWidth;
  if (scrollWidth > viewportWidth + 2) {
    const offender = [...document.querySelectorAll('body *')].find(element => {
      const box = element.getBoundingClientRect();
      return box.width > viewportWidth + 2 && visible(element) && !element.closest('svg');
    });
    add('horizontal-overflow', 'FAIL', offender,
      `Page scroll width is ${scrollWidth}px in a ${viewportWidth}px layout viewport.`);
  }
  if (!document.title.trim()) add('document-title', 'FAIL', document.documentElement, 'The page has no nonempty title.');
  if (!document.documentElement.lang.trim()) add('document-language', 'FAIL', document.documentElement, 'The root element has no language declaration.');

  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')]
    .filter(element => visible(element) && !element.closest('[aria-hidden="true"], [inert]'));
  if (!headings.length) add('heading-structure', 'WARN', null, 'No visible heading was found. Review how users identify and navigate the page.');
  let previous = 0;
  const headingLevels = [];
  for (const heading of headings) {
    const level = Number(heading.getAttribute('aria-level') || heading.localName[1] || 2);
    if (!Number.isInteger(level) || level < 1) continue;
    headingLevels.push(level);
    if (level > previous + 1) add('heading-structure', 'WARN', heading, `Heading level jumps from ${previous || 'the start'} to ${level}.`);
    previous = level;
  }

  const images = [...document.images].filter(visible);
  let unloadedLazy = 0;
  let pendingImages = 0;
  for (const img of images) {
    if (!img.complete) {
      if (img.loading === 'lazy') unloadedLazy++;
      else pendingImages++;
    } else if (img.currentSrc && img.naturalWidth === 0) {
      add('broken-image', 'FAIL', img, 'The browser could not render the selected image source.');
    } else if (!img.currentSrc && !img.parentElement?.matches('picture') && !img.hasAttribute('src') && !img.hasAttribute('srcset')) {
      add('broken-image', 'WARN', img, 'Visible image has no source attribute. Review its placeholder or loading state.');
    }
  }

  const touchControls = 'button, input:not([type="hidden"]), select, textarea, [role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"]';
  for (const control of document.querySelectorAll(touchControls)) {
    if (!visible(control) || control.matches(':disabled, [aria-disabled="true"]') || control.closest('[aria-hidden="true"], [inert]')) continue;
    const { width, height } = control.getBoundingClientRect();
    if (width < 24 || height < 24) add('tap-target', 'WARN', control,
      `Control measures ${Math.round(width)}×${Math.round(height)} CSS px. Review spacing and the actual pointer hit area.`);
  }

  if (marketing && ![...document.querySelectorAll('main img, main video, main canvas, main svg')].some(element =>
    visible(element) && element.getBoundingClientRect().width >= 200 && element.getBoundingClientRect().top < innerHeight)) {
    add('lead-visual-review', 'ADVICE', document.querySelector('main'),
      'Review how the opening composition uses imagery, typography, and product or brand evidence. CSS and decorative artwork need visual inspection.');
  }

  let layoutShift = null;
  if (globalThis.PerformanceObserver?.supportedEntryTypes.includes('layout-shift')) {
    const entries = await new Promise(resolve => {
      const observer = new PerformanceObserver(list => {
        observer.disconnect();
        resolve(list.getEntries());
      });
      observer.observe({ type: 'layout-shift', buffered: true });
      setTimeout(() => { observer.disconnect(); resolve([]); }, 120);
    });
    const shifts = entries.filter(entry => !entry.hadRecentInput).sort((a, b) => a.startTime - b.startTime);
    let start = -Infinity;
    let last = -Infinity;
    let total = 0;
    let largest = 0;
    for (const entry of shifts) {
      if (entry.startTime - last >= 1000 || entry.startTime - start >= 5000) {
        start = entry.startTime;
        total = 0;
      }
      last = entry.startTime;
      total += entry.value;
      largest = Math.max(total, largest);
    }
    layoutShift = { maxWindowScore: Number(largest.toFixed(4)), entries: shifts.length };
  }
  const navigation = performance.getEntriesByType('navigation')[0];
  return {
    findings,
    layout: { viewportWidth, scrollWidth, headingLevels, visibleImages: images.length, unloadedLazy, pendingImages },
    performance: {
      sampleAgeMs: Math.round(performance.now()),
      responseStartMs: navigation ? Math.round(navigation.responseStart) : null,
      loadEventEndMs: navigation ? Math.round(navigation.loadEventEnd) : null,
      layoutShift,
      fontFaces: { listed: document.fonts.size, loaded: [...document.fonts].filter(face => face.status === 'loaded').length },
    },
  };
}

function inspectMotion() {
  const active = document.getAnimations().filter(animation => animation.playState === 'running');
  return {
    matches: matchMedia('(prefers-reduced-motion: reduce)').matches,
    running: active.length,
    infinite: active.filter(animation => animation.effect?.getTiming().iterations === Infinity).length,
  };
}

function inspectFocused(selector) {
  const active = document.activeElement;
  if (!active || active === document.body || active === document.documentElement) return null;
  const rect = active.getBoundingClientRect();
  return {
    selector: selector(active),
    tag: active.localName,
    focusVisible: active.matches(':focus-visible'),
    intersectsViewport: rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth,
  };
}

const namedRoles = new Set([
  'button', 'checkbox', 'combobox', 'link', 'listbox', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'radio', 'searchbox', 'slider', 'spinbutton', 'switch', 'tab', 'textbox', 'treeitem', 'togglebutton',
]);
const imageRoles = new Set(['image', 'img']);

async function checkNames(send, contextId) {
  const { nodes } = await send('Accessibility.getFullAXTree');
  const findings = [];
  for (const node of nodes) {
    const role = node.role?.value;
    const image = imageRoles.has(role);
    if (node.ignored || (!image && !namedRoles.has(role))) continue;
    const name = node.name?.value?.trim();
    const placeholder = name && !image && node.name?.sources?.some(source =>
      source.attribute === 'placeholder' && !source.superseded && !source.invalid);
    if (name && !placeholder) continue;
    findings.push({ node, image, placeholder });
  }
  return Promise.all(findings.map(async ({ node, image, placeholder }, index) => {
    let selector = null;
    if (node.backendDOMNodeId && index < 30) {
      try {
        const { object } = await send('DOM.resolveNode', { backendNodeId: node.backendDOMNodeId, executionContextId: contextId });
        if (object.objectId) {
          const result = await send('Runtime.callFunctionOn', {
            objectId: object.objectId,
            functionDeclaration: `function () { return (${selectorFor.toString()})(this); }`,
            returnByValue: true,
          });
          selector = result.result.value ?? null;
        }
      } catch {
        // A node can disappear after the accessibility snapshot. Preserve the observed finding.
      }
    }
    return {
      checkId: image ? 'image-alternative' : 'control-name', severity: placeholder ? 'WARN' : 'FAIL', selector,
      message: placeholder ? `${node.role.value} relies on placeholder text for its accessible name. Review its persistent label.` :
        `${image ? 'Image' : node.role.value} has no accessible name in Chrome's accessibility tree.`,
    };
  }));
}

function displayUrl(raw) {
  try {
    const url = new URL(raw);
    return (url.origin === 'null' ? `${url.protocol} resource` : `${url.origin}${url.pathname}`).slice(0, 240);
  } catch {
    return 'unknown resource';
  }
}

const isApiRequest = entry => entry.type === 'Fetch' || entry.type === 'XHR';

function networkFindings(requests, httpErrors, failOnApiError) {
  const severities = new Set(['Document', 'Stylesheet', 'Script', 'Image', 'Font', 'Media']);
  const issues = new Map();
  for (const [id, entry] of requests) {
    const strictApi = failOnApiError && isApiRequest(entry);
    if (entry.blocked || (!strictApi && /\/favicon\.ico(?:\?|$)/.test(entry.url))) continue;
    const status = httpErrors.get(id) ?? entry.status;
    const problem = status >= 400 ? `HTTP ${status}` : !entry.failure?.canceled && entry.failure?.errorText;
    if (!problem) continue;
    const asset = displayUrl(entry.url);
    const severity = strictApi || severities.has(entry.type) ? 'FAIL' : 'WARN';
    issues.set(`${entry.type} ${asset} ${problem}`, {
      checkId: 'resource-error', severity, selector: null, message: `${entry.type || 'Resource'} ${problem} for ${asset}.`,
    });
  }
  return [...issues.values()];
}

function resourceTotals(requests) {
  const result = {};
  for (const type of ['Image', 'Font']) {
    const resources = [...requests.values()].filter(entry => entry.type === type && entry.status < 400);
    result[type.toLowerCase()] = {
      count: resources.length,
      encodedBytes: resources.reduce((sum, entry) => sum + (entry.encodedBytes ?? 0), 0),
      cachedOrUnmeasured: resources.filter(entry => !entry.encodedBytes).length,
    };
  }
  return result;
}

async function waitForVisible(evaluate, selector, signal) {
  const expression = `(${hasVisibleMatch.toString()})(${JSON.stringify(selector)}, ${isRendered.toString()})`;
  const started = performance.now();
  let visible;
  while (true) {
    visible = await evaluate(expression);
    const remaining = limits.visibleMs - (performance.now() - started);
    if (visible !== false || remaining <= 0) break;
    await delay(Math.min(100, remaining), undefined, { signal });
  }
  return { selector, visible, waitedMs: Math.round(performance.now() - started), timeoutMs: limits.visibleMs };
}

export async function probeViewport(devTools, target, size, {
  signal: auditSignal, preset, screenshot, allowRemote, isLoopback,
  mobile = false, dpr = 1, requireVisible, failOnApiError = false,
}) {
  const signal = AbortSignal.any([auditSignal, AbortSignal.timeout(limits.viewportMs)]);
  const deadline = performance.now() + limits.viewportMs;
  signal.throwIfAborted();
  const { targetId } = await devTools.send('Target.createTarget', { url: 'about:blank' });
  let unsubscribe;
  try {
    const { sessionId } = await devTools.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => {
      if (signal.aborted) return Promise.reject(signal.reason);
      const timeout = Math.max(1, Math.min(5000, deadline - performance.now()));
      return devTools.send(method, params, sessionId, timeout);
    };
    const requests = new Map();
    const httpErrors = new Map();
    const blocked = new Set();
    const exceptions = new Set();
    const consoleErrors = new Set();
    const loaded = new Set();
    let interceptError;
    unsubscribe = devTools.subscribe(({ sessionId: eventSession, method, params }) => {
      if (sessionId !== eventSession) return;
      if (method === 'Network.requestWillBeSent') {
        requests.set(params.requestId, { url: params.request.url, type: params.type, frame: params.frameId, loader: params.loaderId });
      } else if (method === 'Network.responseReceived') {
        const entry = requests.get(params.requestId);
        if (entry) Object.assign(entry, { type: params.type, status: params.response.status, url: params.response.url });
      } else if (method === 'Network.responseReceivedExtraInfo' && params.statusCode >= 400) {
        // Chrome can report the wire status here even when a rejected resource never reaches responseReceived.
        httpErrors.set(params.requestId, params.statusCode);
      } else if (method === 'Network.loadingFailed') {
        const entry = requests.get(params.requestId);
        if (entry) Object.assign(entry, { type: params.type, failure: params });
      } else if (method === 'Network.loadingFinished') {
        const entry = requests.get(params.requestId);
        if (entry) entry.encodedBytes = params.encodedDataLength;
      } else if (method === 'Network.webSocketCreated' && !allowRemote && !isLoopback(new URL(params.url))) {
        blocked.add(displayUrl(params.url));
      } else if (method === 'Page.lifecycleEvent' && params.name === 'load') {
        loaded.add(`${params.frameId}/${params.loaderId}`);
      } else if (method === 'Runtime.exceptionThrown') {
        const { exceptionDetails: details } = params;
        exceptions.add((details.exception?.description ?? details.text).split('\n')[0].slice(0, 300));
      } else if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
        const message = params.args.map(arg => arg.value ?? arg.description ?? arg.type).join(' ').slice(0, 300);
        consoleErrors.add(message || 'Chrome recorded a console.error call.');
      } else if (method === 'Fetch.requestPaused') {
        const url = new URL(params.request.url);
        const deny = /^https?:$/.test(url.protocol) && !isLoopback(url);
        if (deny) {
          blocked.add(displayUrl(url.href));
          const entry = requests.get(params.networkId);
          if (entry) entry.blocked = true;
        }
        const action = deny ? 'Fetch.failRequest' : 'Fetch.continueRequest';
        send(action, { requestId: params.requestId, ...(deny ? { errorReason: 'BlockedByClient' } : {}) })
          .catch(error => { interceptError ??= error; });
      }
    });

    await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable'].map(method => send(method)));
    await Promise.all([
      send('Page.setLifecycleEventsEnabled', { enabled: true }),
      send('Network.setBypassServiceWorker', { bypass: true }),
      send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: dpr, mobile }),
      ...(mobile ? [send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })] : []),
      send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }),
      ...(allowRemote ? [] : [send('Fetch.enable', { patterns: [{ urlPattern: 'http*://*' }] })]),
    ]);

    const navigation = await send('Page.navigate', { url: target });
    const blockedMessage = () => `${blocked.size} off-loopback request destination(s) blocked by default. ${[...blocked].slice(0, 5).join(', ')}. Use --allow-remote only for authorized network access.`;
    if (navigation.errorText || navigation.isDownload || !navigation.loaderId) {
      throw Error(blocked.size ? blockedMessage() : `Navigation did not load a web document (${navigation.errorText || 'no document loader'}).`);
    }

    await waitFor(() => loaded.has(`${navigation.frameId}/${navigation.loaderId}`), limits.navigationMs, 'page load', signal);
    const response = [...requests.values()].find(entry => entry.type === 'Document' && entry.frame === navigation.frameId && entry.loader === navigation.loaderId);
    if (!response || response.status < 200 || response.status >= 400 || !Number.isFinite(response.status)) {
      throw Error(`Navigation did not return a successful document${response?.status ? ` (HTTP ${response.status})` : ''}.`);
    }
    const { executionContextId: contextId } = await send('Page.createIsolatedWorld', { frameId: navigation.frameId, worldName: 'audit-ui' });
    const evaluate = async expression => {
      signal.throwIfAborted();
      const result = await send('Runtime.evaluate', { expression, contextId, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw Error(`A browser probe could not run (${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}).`);
      return result.result.value;
    };
    if (!await evaluate(`Boolean(document.body && ['text/html', 'application/xhtml+xml'].includes(document.contentType))`)) {
      throw Error('The navigated response is not an HTML document.');
    }

    await delay(limits.initialSampleMs, undefined, { signal });
    const requiredVisible = requireVisible && await waitForVisible(evaluate, requireVisible, signal);
    const emulation = mobile && await evaluate(`(${inspectEmulation.toString()})()`);
    const sample = await evaluate(`(${inspectDocument.toString()})(${selectorFor.toString()}, ${isRendered.toString()}, ${preset === 'marketing'})`);
    const findings = [...sample.findings, ...await checkNames(send, contextId)];
    const issues = [];
    if (requiredVisible?.visible === null) issues.push(`Invalid CSS selector for --require-visible ${JSON.stringify(requireVisible)}.`);
    if (requiredVisible?.visible === false) findings.push({
      checkId: 'required-visible', severity: 'FAIL', selector: requireVisible,
      message: `No visible element matched ${JSON.stringify(requireVisible)} within ${limits.visibleMs} ms.`,
    });
    if (mobile) {
      if (Math.abs(emulation.dpr - dpr) > 0.001 || !emulation.maxTouchPoints) {
        issues.push('Chromium did not confirm the requested mobile DPR and touch emulation.');
      }
      if (!emulation.viewportMeta?.trim()) findings.push({
        checkId: 'mobile-viewport', severity: 'WARN', selector: null,
        message: 'No nonempty viewport meta tag. Check mobile layout width and initial scaling.',
      });
    }
    let image;
    if (screenshot) {
      const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      image = Buffer.from(data, 'base64');
    }

    const before = await evaluate(`(${inspectMotion.toString()})()`);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await delay(120, undefined, { signal });
    const after = await evaluate(`(${inspectMotion.toString()})()`);
    if (!after.matches) issues.push('Chrome did not confirm reduced-motion emulation.');
    if (after.infinite > 0) findings.push({ checkId: 'reduced-motion', severity: 'WARN', selector: null,
      message: `${after.infinite} infinite browser animation(s) still running with reduced motion enabled. Review their purpose and behavior.` });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

    const steps = [];
    let reachedPageBoundary = false;
    for (let index = 0; index < limits.tabPresses; index++) {
      signal.throwIfAborted();
      const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 };
      await send('Input.dispatchKeyEvent', { ...key, type: 'rawKeyDown' });
      await send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' });
      const focus = await evaluate(`(${inspectFocused.toString()})(${selectorFor.toString()})`);
      if (!focus) {
        reachedPageBoundary = true;
        break;
      }
      steps.push(focus);
    }

    if (sample.layout.pendingImages) issues.push(`${sample.layout.pendingImages} visible eager image(s) were still loading at the sample boundary.`);
    if (sample.performance.layoutShift === null) issues.push('Layout-shift observations were unavailable in this browser.');
    if (interceptError) issues.push(`Browser request routing was interrupted (${interceptError.message}).`);
    if (blocked.size) issues.push(blockedMessage());
    for (const message of exceptions) findings.push({ checkId: 'runtime-exception', severity: 'FAIL', selector: null, message });
    for (const message of consoleErrors) findings.push({ checkId: 'console-error', severity: 'WARN', selector: null, message });
    findings.push(...networkFindings(requests, httpErrors, failOnApiError));
    return {
      findings, issues, image, finalUrl: displayUrl(response.url),
      observations: {
        ...(mobile && { mobile: emulation }),
        ...(requiredVisible && { requiredVisible }),
        ...(failOnApiError && { apiRequests: [...requests.values()].filter(isApiRequest).length }),
        layout: sample.layout, performance: sample.performance, resources: resourceTotals(requests),
        focus: { steps, reachedPageBoundary, maxTabs: limits.tabPresses },
        reducedMotion: { matches: after.matches, before, after },
      },
    };
  } finally {
    unsubscribe?.();
    try { await devTools.send('Target.closeTarget', { targetId }, undefined, 1000); } catch {}
  }
}
