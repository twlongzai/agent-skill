# Mobile performance

Use this guide for a reported slowdown, a large interactive surface or a performance requirement. Start with the affected action and the project's budget. Keep the [visual checks](visual-quality.md#language-media-and-performance) for images, fonts and motion.

## Reproduce the slow path

Compare equivalent production builds with the same data, device, browser, cache state and network profile. Repeat the action and record the range. Separate a cold visit from a warm return and a document load from a client-side route change. Use realistic long labels, images and result counts.

Use [network and CPU throttling](https://developer.chrome.com/docs/devtools/performance/reference) to isolate a bottleneck. Repeat consequential changes on the target phones, including a lower-powered Android device when representative. Label each run as simulated or physical. A desktop slowdown factor cannot establish phone memory pressure, thermal limits or scrolling smoothness.

## Follow the trace

| Symptom | Inspect and act | Check again |
| --- | --- | --- |
| The first useful screen appears late | Identify the largest visible element. Separate server wait, resource discovery, transfer and render delay. Prioritize the actual critical resource and defer unrelated scripts. | Reload with a cold cache. Verify the primary action works as soon as it looks available. |
| A tap or keystroke feels lost | Separate input delay, handler time and rendering. Show pending feedback promptly, limit the work triggered by each edit and [split long tasks](https://web.dev/articles/optimize-long-tasks) when the trace warrants it. | Measure both the next visual response and the eventual result under slow network conditions. |
| Search results or controls jump | Track shifts when data, validation errors, images or fonts arrive. Reserve predictable space and keep focus and scroll anchored to the user's task. | Test empty, short and long responses at enlarged text sizes and during keyboard changes. |
| Scrolling stalls on a long list | Compare DOM size, repeated layout and image decoding. Try pagination or rendering a window of rows if the cost grows with the list. Use stable record IDs. | Check variable row heights, Back restoration, keyboard focus and reading order with VoiceOver and TalkBack. A recycled row must never activate the wrong record. |
| Each visit gets slower | Repeat list → detail → Back and background → resume. Compare retained nodes, timers, duplicate requests and memory trends where supported. Release stale resources when the view loses ownership. | Revisit the same records. Check for accumulating work, broken restoration or lost edits. One heap sample cannot establish a leak. |

## Report the right measure

[Core Web Vitals](https://web.dev/articles/vitals) use the 75th percentile of field visits, with mobile and desktop assessed separately. The recommended good thresholds are LCP ≤ 2.5 s for loading, INP ≤ 200 ms for responsiveness and CLS ≤ 0.1 for visual stability. Report available populations, time window and coverage. Mark unavailable metrics as unmeasured. A local screenshot or a single trace cannot establish those percentiles.

For a single-page search, time the committed query to the visible matching results separately from feedback on the tap. [INP](https://web.dev/articles/inp) measures responsiveness to the next paint and can look good while the results take seconds. Name custom timings explicitly. Repeat the [mobile acceptance checks](mobile-testing.md) affected by the optimization.
