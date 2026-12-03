# ChikaTG Agent Guide

## Where to Look First

- **Domain language**: Read [`GLOSSARY.md`](GLOSSARY.md) whenever naming types, components, docs, or user-facing labels.
- **Architecture decisions**: Read [`docs/adr/`](docs/adr) before modifying auth/client lifecycle (`0001`), message counting (`0002`), credential presets (`0003`), or PWA caching/updates (`0004`).

## Non-Obvious Invariants

- **Friendly everyday copy**: Never expose raw technical jargon (`MTProto`, `FLOOD_WAIT`, `RPC`, `IndexedDB`, `TL`) in user-facing UI strings; translate Telegram errors through `friendlyTelegramError` in `src/lib/utils.ts`.
- **Vite + `@mtcute/wasm`**: Keep `optimizeDeps.exclude: ['@mtcute/wasm']` and `build.rollupOptions.external: ['node:fs/promises', 'node:crypto']` in `vite.config.ts`, plus Workbox `maximumFileSizeToCacheInBytes` >= 6 MiB so the WASM binary precaches cleanly.
- **Single dark theme**: Uses standard Tailwind colors (`zinc-950` / `zinc-900` dark surfaces, `blue-600` primary actions, `red-600` / `red-400` danger and errors, `emerald-500` / `emerald-400` success, `amber-500` / `amber-400` warnings/archived/pauses) with no custom CSS-variable color palette or light/dark theme toggle.
- **Typography split**: Use `font-heading` (`Della Respira`) for brand titles, headings, and Memo Card titles; use `font-body` (`Plus Jakarta Sans`) at readable sizes (`14px–16px`) for body text, inputs, phone numbers, and counters.
- **QR contrast**: Always render the QR SVG inside a solid white container (`bg-white`) with generous padding so phone cameras scan reliably in dark mode.
- **mtcute client rules**:
  - Pass `disableUpdates: true` and `network: { middlewares: networkMiddlewares.basic({ floodWaiter: { maxWait: 0 } }) }` on every `TelegramClient` so `FLOOD_WAIT` surfaces to UI countdown timers and respects user cancellation.
  - `searchMessages` takes **`fromUser: 'me'`** (not `fromId`) and returns total count on `res.total`.
  - Use `deleteMessagesById(chatId, ids, { revoke: true })` so deletions always apply for everyone.
- **Group counting & Purge Run safety**:
  - Load groups explicitly via `fetchAllGroupsResumable` (`messages.getDialogs` folder `0` active + folder `1` archived) cached in `localStorage` per Account (`chikatg:groups:<accountId>`), and keep `allGroupsRef` + state in sync without refetching when filters change.
  - Fetch sent message counts strictly on demand inside a Group's Memo Card (never iterate counts across the whole Group list).
  - Cap Verification Passes at 3 and stop early when `searchMessages` returns only IDs already attempted in the current pass (stuck system/protected messages).
  - Wrap rate-limited Telegram calls with `withFloodWaitRetry` (`src/telegram/flood-wait.ts`) so `FLOOD_WAIT` counts down in a floating toast/card and auto-resumes from the exact cursor without wiping already-loaded groups.
  - Keep `AccountSwitcher` and PWA refresh actions disabled while a Purge Run is active.
  - Keep `Navbar` free of extra nav links so mobile layouts never wrap or collide with `AccountSwitcher`.
- **Local dev/preview servers**: Always bind to `127.0.0.1`, never `0.0.0.0`.

## Verification Commands

Run all three after code changes:

- `npx tsc --noEmit`
- `npm test`
- `npm run build`
