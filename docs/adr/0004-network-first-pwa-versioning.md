# Network-First HTML with Versioned PWA Precaching

- Status: accepted

ChikaTG uses `vite-plugin-pwa` (Workbox) to cache hashed JS/CSS/WASM/font assets locally while serving HTML navigation `NetworkFirst` (`navigateFallback: null`) and polling a build-generated `/version.json` (`NetworkOnly`, `cache: 'no-store'`) on load, navigation, and window focus.

## Considered Options

- **Pure browser HTTP cache with no service worker**: Misses offline/fast-revisit asset caching for the large `@mtcute/wasm` payload.
- **Precached `index.html` with `autoUpdate` SW**: Risks either serving stale entry HTML after rapid deployments or forcefully reloading mid-Purge Run.

## Consequences

- Users get instant local loading of static assets while online visits always pull the newest `index.html`.
- `/version.json` mismatch against `__APP_VERSION__` is the source of truth for displaying the refresh banner; a waiting Service Worker whose remote version matches `__APP_VERSION__` is silently activated via `SKIP_WAITING` without reloading.
- Clicking Refresh awaits `controllerchange` after `SKIP_WAITING` (with a short fallback timeout) before reloading, and reload controls stay deferred while a Purge Run is active.
