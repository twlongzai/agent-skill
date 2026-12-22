# Mobile Browser Compatibility

Use when choosing features or assessing support for Safari on iPhone and Chrome on Android. Keep scope tied to the requested browsing context. Treat embedded web views and installed apps as separate targets only when requested.

## Establish the support range

1. Check the product's support policy, build targets, existing tests and available usage data. Record iOS and Safari versions together, and Android and Chrome versions together. Distinguish the minimum supported pair, a current pair and the versions actually tested. If no minimum is specified, state the tested range and leave the minimum undecided.
2. Check the relevant Safari on iOS and Chrome for Android entries in the feature's compatibility table, including flags and partial support. [Baseline](https://developer.mozilla.org/en-US/docs/Glossary/Baseline/Compatibility) gives a useful overview. Confirm required behaviour on the project's target versions.
3. Check the production build on the oldest supported targets when available. Build settings govern which JavaScript syntax reaches the browser. A runtime check cannot rescue a script that failed to parse. Confirm CSS and Web API support separately.

## Preserve a working path

Start with the simplest implementation that completes the task. Use [feature detection](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Browser_detection_using_the_user_agent) instead of branching on a device name, user-agent string or screen width. Put basic CSS before enhanced declarations and use [@supports](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@supports) for related rules. Test the result with the enhancement absent or rejected.

| Capability | Enhancement | Usable fallback |
| --- | --- | --- |
| Full-height page | Use [dynamic viewport units](mobile-web-apps.md) where toolbar changes matter | Keep content in normal flow with a scrollable page |
| Native sharing | Call [navigator.share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) from a user action when available. Check file support with `navigator.canShare` before sharing files | Offer a selectable public link or the original download. Respect cancellation |
| Live camera | Request only the required tracks with [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) | Offer a [file chooser](mobile-forms-and-input.md) where an existing photo is acceptable |
| Nearby results | Request [geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API) when the user chooses nearby search | Offer an address or area field and keep search available after a timeout |

## Handle permissions at the point of use

- Explain what the feature needs and why. Check the secure context, API availability, user activation requirements and any embedding Permissions Policy. Test over HTTPS on the phone. A desktop localhost preview can behave differently from a phone opening an HTTP LAN address.
- Invoke the capability from the relevant action. Handle rejection even when the method exists. Distinguish dismissal, denial, policy restrictions and device errors where the API permits. Avoid repeated prompts. If the task requires the unavailable feature, explain how to resume and preserve the user's progress.
- When leaving live capture, [stop each acquired track](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/stop) and detach the preview. If permission resolves after the user leaves, release that stream too.
- Use [mobile testing](mobile-testing.md) to record the working path, unavailable or denied path, observed version pairs and unverified gaps. Label a simulated denial separately from a system permission prompt.
