# Advanced Reference: Component Patterns & Code Templates

Read only the example needed for the requested artifact. JSX examples assume React is provided by the host; use normal module exports in applications or explicitly ordered scripts in standalone prototypes. Values and content are illustrative, not real product data. Match the project's design system and verify the integrated result.

## Table of Contents

1. [Responsive Slide Engine](#responsive-slide-engine)
2. [Device Simulation Frames](#device-simulation-frames)
3. [Tweaks Panel Implementation](#tweaks-panel-implementation)
4. [Animation Timeline Engine](#animation-timeline-engine)
5. [Design Canvas (Multi-option Comparison)](#design-canvas)
6. [Dark Mode Toggle](#dark-mode-toggle)
7. [Data Visualization Templates](#data-visualization-templates)
8. [Color System Best Practices](#color-system-best-practices)
9. [Font Recommendations](#font-recommendations-non-default-choices)
10. [Color and Font Pairing](#color-and-font-pairing-reference)

---

## Responsive Slide Engine

For fixed-size presentations that auto-fit to a viewport. Put the script after the stage, slides, counter, and optional previous/next controls. Use a deck-specific `data-deck-id` on `.stage` when several decks share an origin.

**Key conventions**:
- Internal arrays use 0-indexed, **but numbers displayed to the user are always 1-indexed**
- Each `<section class="slide">` gets `data-screen-label="01 Title"`, `data-screen-label="02 Agenda"`, etc. for easy reference
- Control buttons go **outside** the `.stage` scaled container to ensure usability on small screens

```html
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { 
    background: #000; 
    display: flex; 
    align-items: center; 
    justify-content: center;
    height: 100vh;
    overflow: hidden;
    font-family: system-ui, sans-serif;
  }
  .stage {
    width: 1920px;
    height: 1080px;
    flex-shrink: 0;
    position: relative;
    transform-origin: center center;
  }
  .slide {
    position: absolute;
    inset: 0;
    display: none;
    padding: 80px;
  }
  .slide.active { display: flex; }
  .controls {
    position: fixed;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 12px;
    z-index: 1000;
  }
  .controls button {
    padding: 8px 16px;
    border: none;
    border-radius: 6px;
    background: rgba(255,255,255,0.15);
    color: white;
    cursor: pointer;
    font-size: 14px;
  }
  .slide-counter {
    position: fixed;
    bottom: 20px;
    right: 20px;
    color: rgba(255,255,255,0.6);
    font-size: 14px;
  }
</style>

<script>
  // Auto-fit scaling
  function scaleStage() {
    const stage = document.querySelector('.stage');
    const scaleX = window.innerWidth / 1920;
    const scaleY = window.innerHeight / 1080;
    const scale = Math.min(scaleX, scaleY);
    stage.style.transform = `scale(${scale})`;
  }
  window.addEventListener('resize', scaleStage);
  scaleStage();

  // Slide navigation; storage may be unavailable in restricted previews.
  const deckId = document.querySelector('.stage').dataset.deckId || window.location.pathname;
  const storageKey = `slideIndex:${deckId}`;
  let savedIndex = 0;
  try { savedIndex = Number(localStorage.getItem(storageKey) || '0'); } catch {}
  let current = Number.isInteger(savedIndex) ? savedIndex : 0;
  const slides = document.querySelectorAll('.slide');
  
  function showSlide(n) {
    if (!slides.length) {
      document.querySelector('.slide-counter').textContent = '0 / 0';
      return;
    }
    current = Math.max(0, Math.min(Number.isInteger(n) ? n : 0, slides.length - 1));
    slides.forEach((s, i) => s.classList.toggle('active', i === current));
    try { localStorage.setItem(storageKey, String(current)); } catch {}
    // Display 1-indexed to user, store 0-indexed internally
    document.querySelector('.slide-counter').textContent = `${current + 1} / ${slides.length}`;
  }
  
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey ||
        e.target?.closest('input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"])')) return;
    if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      showSlide(current + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      showSlide(current - 1);
    }
  });

  document.querySelector('[data-slide-prev]')?.addEventListener('click', () => showSlide(current - 1));
  document.querySelector('[data-slide-next]')?.addEventListener('click', () => showSlide(current + 1));
  
  showSlide(current);
</script>
```

---

## Device Simulation Frames

### iPhone Frame

The viewport keeps the 390 × 844 frame at its authored size. In a narrow column it scrolls horizontally, with a labeled focus stop for keyboard scrolling.

```jsx
const IPhoneFrame = ({ children, title = "App" }) => (
  <div role="region" aria-label={`${title} device preview`} tabIndex={0} style={{
    width: '100%',
    maxWidth: 390,
    minWidth: 0,
    overflowX: 'auto'
  }}>
    <IPhoneCanvas>{children}</IPhoneCanvas>
  </div>
);

const IPhoneCanvas = ({ children }) => (
  <div style={{
    width: 390,
    height: 844,
    boxSizing: 'border-box',
    borderRadius: 48,
    border: '12px solid #1a1a1a',
    overflow: 'hidden',
    position: 'relative',
    boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
    background: '#fff'
  }}>
    {/* Status bar */}
    <div style={{
      height: 54,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 24px',
      fontSize: 14,
      fontWeight: 600
    }}>
      <span>9:41</span>
      <div style={{
        width: 126,
        height: 34,
        background: '#1a1a1a',
        borderRadius: 20,
        position: 'absolute',
        left: '50%',
        transform: 'translateX(-50%)',
        top: 8
      }} />
      <span>5G 100%</span>
    </div>
    {/* Content */}
    <div style={{ height: 'calc(100% - 54px)', overflow: 'auto' }}>
      {children}
    </div>
    {/* Home indicator */}
    <div style={{
      position: 'absolute',
      bottom: 8,
      left: '50%',
      transform: 'translateX(-50%)',
      width: 134,
      height: 5,
      background: '#1a1a1a',
      borderRadius: 3
    }} />
  </div>
);
```

### Browser Window Frame

```jsx
const BrowserFrame = ({ children, url = "https://example.com", title = "Page" }) => (
  <div style={{
    borderRadius: 12,
    overflow: 'hidden',
    boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
    border: '1px solid #e5e5e5'
  }}>
    {/* Title bar */}
    <div style={{
      background: '#f5f5f5',
      padding: '12px 16px',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      borderBottom: '1px solid #e5e5e5'
    }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#ff5f57' }} />
        <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#febc2e' }} />
        <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#28c840' }} />
      </div>
      <div style={{
        flex: 1,
        background: '#fff',
        borderRadius: 6,
        padding: '6px 12px',
        fontSize: 13,
        color: '#666',
        border: '1px solid #e0e0e0'
      }}>
        {url}
      </div>
    </div>
    {/* Content */}
    <div style={{ background: '#fff' }}>
      {children}
    </div>
  </div>
);
```

---

## Tweaks Panel Implementation

Give config keys human-readable names. This snippet uses React 18+ because `useId` keeps label targets distinct across panels mounted in the same root. If the same page mounts independent React roots, give each root a distinct `identifierPrefix`.

In a React 17 host, remove the `React.useId()` call and destructure `panelId` from the component props. Supply a stable, document-unique prefix ending in a colon for each mounted panel, such as `panelId="layout-preview:"`. Keep the key-based `inputId` calculation so field IDs stay stable when config keys are reordered.

```jsx
const TweaksPanel = ({ config, onChange, visible }) => {
  const panelId = React.useId();
  if (!visible) return null;
  
  return (
    <div style={{
      position: 'fixed',
      insetBlockEnd: 20,
      insetInlineEnd: 20,
      width: 'min(280px, calc(100% - 40px))',
      maxHeight: 'calc(100dvh - 40px)',
      boxSizing: 'border-box',
      overflowY: 'auto',
      background: 'rgba(24, 24, 27, 0.95)',
      backdropFilter: 'blur(12px)',
      borderRadius: 12,
      padding: 16,
      color: '#fff',
      fontSize: 13,
      zIndex: 9999,
      boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      border: '1px solid rgba(255,255,255,0.1)'
    }}>
      <div style={{ fontWeight: 600, marginBottom: 12, fontSize: 14 }}>Tweaks</div>
      
      {Object.entries(config).map(([key, value]) => {
        const inputId = `${panelId}-${encodeURIComponent(key)}`;
        return (
          <div key={key} style={{ marginBottom: 12 }}>
            <label htmlFor={inputId} style={{ display: 'block', marginBottom: 4, opacity: 0.7, overflowWrap: 'anywhere' }}>
              {key}
            </label>
            {typeof value === 'boolean' ? (
              <input
                id={inputId}
                type="checkbox"
                checked={value}
                onChange={e => onChange({ ...config, [key]: e.target.checked })}
              />
            ) : typeof value === 'number' ? (
              <input
                id={inputId}
                type="range"
                min="0"
                max="100"
                value={value}
                onChange={e => onChange({ ...config, [key]: Number(e.target.value) })}
                style={{ width: '100%', marginInline: 0 }}
              />
            ) : value.startsWith('#') ? (
              <input
                id={inputId}
                type="color"
                value={value}
                onChange={e => onChange({ ...config, [key]: e.target.value })}
              />
            ) : (
              <input
                id={inputId}
                type="text"
                value={value}
                onChange={e => onChange({ ...config, [key]: e.target.value })}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  background: 'rgba(255,255,255,0.1)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: 4,
                  padding: '4px 8px',
                  color: '#fff'
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
```

---

## Animation Timeline Engine

`time` is normalized to 0–1. Pausing excludes the paused interval from elapsed time, and `seek(fraction)` works while paused or playing. A duration change preserves current normalized progress. The loop wraps after the endpoint. `useTime(duration)` starts playing by default. Pass `false` as the second argument to start paused, then use `setPlaying` to control playback.

```jsx
const useTime = (duration = 5000, initiallyPlaying = true) => {
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('Timeline duration must be a positive number of milliseconds');
  }
  const [time, setTime] = React.useState(0);
  const [playing, setPlaying] = React.useState(initiallyPlaying);
  const frameRef = React.useRef();
  const previousFrameRef = React.useRef(null);
  const progressRef = React.useRef(0);

  const seek = React.useCallback(fraction => {
    if (!Number.isFinite(fraction)) return;
    progressRef.current = Math.max(0, Math.min(1, fraction));
    previousFrameRef.current = null;
    setTime(progressRef.current);
  }, []);
  
  React.useEffect(() => {
    previousFrameRef.current = null;
    if (!playing) return;
    const animate = (timestamp) => {
      if (previousFrameRef.current !== null) {
        const elapsed = Math.max(0, timestamp - previousFrameRef.current);
        if (elapsed > 0) progressRef.current = (progressRef.current + elapsed / duration) % 1;
      }
      previousFrameRef.current = timestamp;
      setTime(progressRef.current);
      frameRef.current = requestAnimationFrame(animate);
    };
    frameRef.current = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frameRef.current);
      previousFrameRef.current = null;
    };
  }, [playing, duration]);
  
  return { time, playing, setPlaying, seek };
};

const Easing = {
  linear: t => t,
  easeInOut: t => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t,
  easeOut: t => 1 - Math.pow(1 - t, 3),
  easeIn: t => t * t * t,
  spring: t => 1 - Math.pow(Math.E, -6 * t) * Math.cos(8 * t)
};

const interpolate = (t, from, to, easing = Easing.easeInOut) => {
  const progress = easing(Math.max(0, Math.min(1, t)));
  return from + (to - from) * progress;
};

// Example scene values derived from time:
// const opacity = interpolate(time, 0, 1);
// const x = interpolate(time, -100, 0, Easing.spring);
```

### Reduced-motion Preview

Mount this host in the browser and pass a render function as `children` to draw the scene at the current `time`. It starts at a still frame when reduced motion is requested. If that preference is enabled during playback, the preview pauses and waits for the user to press Play. The scrubber works in either state.

```jsx
const usePreviewTime = duration => {
  const [motionPreference] = React.useState(() => window.matchMedia('(prefers-reduced-motion: reduce)'));
  const timeline = useTime(duration, !motionPreference.matches);
  const { setPlaying } = timeline;

  React.useEffect(() => {
    const pauseForReducedMotion = event => {
      if (event.matches) setPlaying(false);
    };
    motionPreference.addEventListener('change', pauseForReducedMotion);
    pauseForReducedMotion(motionPreference);
    return () => motionPreference.removeEventListener('change', pauseForReducedMotion);
  }, [motionPreference, setPlaying]);

  return timeline;
};

const TimelinePreview = ({ duration, children }) => {
  const { time, playing, setPlaying, seek } = usePreviewTime(duration);
  return (
    <div>
      {children(time)}
      <button type="button" onClick={() => setPlaying(value => !value)}>
        {playing ? 'Pause animation' : 'Play animation'}
      </button>
      <input
        aria-label="Animation progress"
        type="range"
        min="0"
        max="1"
        step="0.001"
        value={time}
        onChange={event => seek(Number(event.target.value))}
      />
    </div>
  );
};
```

---

## Design Canvas

Use `columns` as the maximum number of side-by-side options. The grid drops tracks as the container narrows and shows one option per row once the cards can no longer share a row.

```jsx
const DesignCanvas = ({ options, columns = 3 }) => {
  const gap = 24;
  const preferredTrack = `calc((100% - ${(columns - 1) * gap}px) / ${columns})`;
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, max(16rem, ${preferredTrack})), 1fr))`,
      gap,
      padding: 'clamp(12px, 4vw, 40px)',
      background: '#f8f9fa',
      minHeight: '100vh'
    }}>
      {options.map((option, i) => (
        <div key={i} style={{
          background: '#fff',
          borderRadius: 12,
          minWidth: 0,
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
        }}>
          <div style={{
            padding: '12px 16px',
            borderBottom: '1px solid #eee',
            fontSize: 13,
            fontWeight: 600,
            color: '#666',
            overflowWrap: 'anywhere'
          }}>
            Option {String.fromCharCode(65 + i)}: {option.label}
          </div>
          <div style={{ padding: 16, overflowX: 'auto' }}>
            {option.content}
          </div>
        </div>
      ))}
    </div>
  );
};
```

---

## Dark Mode Toggle

The provider initializes from the system preference. A consuming component can use `React.useContext(ThemeContext)` and call `setDark(!dark)` from a labeled toggle. Add live system-preference synchronization or persistence only when needed by the brief.

```jsx
const ThemeContext = React.createContext(null);

const ThemeProvider = ({ children }) => {
  const [dark, setDark] = React.useState(
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  
  const theme = dark ? {
    bg: '#0a0a0b',
    surface: '#18181b',
    border: '#27272a',
    text: '#fafafa',
    textMuted: '#a1a1aa',
    primary: '#3b82f6'
  } : {
    bg: '#ffffff',
    surface: '#f4f4f5',
    border: '#e4e4e7',
    text: '#18181b',
    textMuted: '#71717a',
    primary: '#2563eb'
  };
  
  return (
    <ThemeContext.Provider value={{ theme, dark, setDark }}>
      <div style={{ background: theme.bg, color: theme.text, minHeight: '100vh' }}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
};
```

---

## Data Visualization Templates

### Chart.js Quick Start

```html
<canvas id="myChart" width="800" height="400"></canvas>
<script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
<script>
  const ctx = document.getElementById('myChart').getContext('2d');
  // Illustrative sample data: replace with supplied data or label it as a demo.
  new Chart(ctx, {
    type: 'line', // bar, pie, doughnut, radar, etc.
    data: {
      labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
      datasets: [{
        label: 'Revenue',
        data: [12, 19, 3, 5, 2, 3],
        borderColor: '#3b82f6',
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        tension: 0.4,
        fill: true
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: { beginAtZero: true, grid: { color: '#f0f0f0' } },
        x: { grid: { display: false } }
      }
    }
  });
</script>
```

---

## Color System Best Practices

Use oklch to define a harmonious color system:

```css
:root {
  /* oklch-based color system */
  --primary-h: 250;  /* hue */
  --primary: oklch(0.55 0.25 var(--primary-h));
  --primary-light: oklch(0.75 0.15 var(--primary-h));
  --primary-dark: oklch(0.35 0.2 var(--primary-h));
  
  /* Neutrals */
  --gray-50: oklch(0.98 0.002 250);
  --gray-100: oklch(0.96 0.004 250);
  --gray-200: oklch(0.92 0.006 250);
  --gray-300: oklch(0.87 0.008 250);
  --gray-400: oklch(0.71 0.01 250);
  --gray-500: oklch(0.55 0.014 250);
  --gray-600: oklch(0.45 0.014 250);
  --gray-700: oklch(0.37 0.014 250);
  --gray-800: oklch(0.27 0.014 250);
  --gray-900: oklch(0.21 0.014 250);
}
```

---

## Font Recommendations (Non-default Choices)

> ⚠️ **These are experience-based suggestions, not hard rules.**
> - Always prefer fonts already specified by the brand or design system; only refer to this table when the user hasn't provided any font scheme.
> - Inter, Roboto, Arial, Fraunces, and system fonts are valid choices. Select by brand fit, readability, language coverage, licensing, and availability; do not replace a working font just to avoid a name.
> - When choosing fonts, focus on "personality fit" rather than "what's trendy." The table below lists common high-quality choices, not an exhaustive list.

| Use Case | Recommendation | Google Fonts Name |
|------|------|------------------|
| Modern headings | Plus Jakarta Sans | Plus+Jakarta+Sans |
| Elegant body text | Outfit | Outfit |
| Technical feel | Space Grotesk | Space+Grotesk |
| Premium brand | Sora | Sora |
| Editorial feel | Newsreader | Newsreader |
| Handwritten style | Caveat | Caveat |
| Monospace / code | JetBrains Mono | JetBrains+Mono |

```html
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
```

---

## Color and Font Pairing Reference

> **These are experience-based pairing suggestions, not hard rules.** When no design context is supplied, use one as a starting point if it fits the brief, then verify readability and language coverage.
> Once the user provides a brand / design system / reference site, drop this table immediately and follow their materials.

For quickly establishing a visual system with personality:

| Style | Primary Color (oklch) | Font Pairing | Best For |
|---|---|---|---|
| Modern tech | `oklch(0.55 0.25 250)` blue-violet | Space Grotesk + Inter | SaaS, dev tools, AI products |
| Elegant editorial | `oklch(0.35 0.10 30)` warm brown | Newsreader + Outfit | Content platforms, blogs, editorial |
| Premium brand | `oklch(0.20 0.02 250)` near-black | Sora + Plus Jakarta Sans | Luxury, consulting, finance |
| Lively consumer | `oklch(0.70 0.20 30)` coral | Plus Jakarta Sans + Outfit | E-commerce, lifestyle, social |
| Minimal professional | `oklch(0.50 0.15 200)` teal-blue | Outfit + Space Grotesk | Data products, dashboards, B2B |
| Artisan warmth | `oklch(0.55 0.15 80)` caramel | Caveat (decorative) + Newsreader | Food & beverage, education, creative |

Review a pairing for purpose and readability:
- Similar heading and body faces should still produce a clear hierarchy through size, weight, and spacing.
- Gradients and accent colors should preserve contrast and serve the supplied brand or brief.
- Additional font families should have a defined role; remove redundant families when they add complexity without helping the reader.
