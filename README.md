<div align="center">
  <img src="./public/logo.png" alt="ChikaTG logo" width="88" />
  <h1>ChikaTG</h1>
  <p><strong>100% browser-based Telegram utility PWA — zero backend servers.</strong></p>
  <p>Everyday Telegram cleanup and management tools built directly on Telegram's browser protocol with <a href="https://github.com/mtcute/mtcute">@mtcute/web</a>.</p>
</div>

---

## Features

### Delete All My Messages in a Group (`/delete-all-in-group`)
Clean up every message you sent in any **Group** (Basic Groups, Supergroups, and Forum Supergroups — excluding DMs, bots, and broadcast channels):
- **Quick Direct Lookup**: Paste a `@username`, Group ID (`-100...` or numeric), or Telegram message link (`https://t.me/c/1234/345` or `https://t.me/groupname/345`) to jump straight to that Group's **Memo Card**.
- **Explicit Resumable Group Loading & Caching**: Load active and archived Groups on demand (`messages.getDialogs` folder `0` + `1`) and cache them locally per **Account** for instant subsequent visits.
- **Instant Client-Side Filters & Search**: Filter cached Groups across `All (incl. archived)`, `All except archived`, `Supergroups`, `Forums`, and `Basic`, plus live filter or Telegram-backed search (`Enter` / button) with partial Group ID matching.
- **On-Demand Message Counting**: Counts messages you authored (`fromUser: 'me'`) only when you open a Group's **Memo Card** instead of hammering rate limits across your entire chat list.
- **4-Second Safety Hold & Global Revoke**: Hold the red confirmation button for 4 seconds to start a **Purge Run**, deleting messages in 100-message batches for everyone (`revoke: true`).
- **Rate-Limit Auto-Resume**: Floating countdown notifications automatically pause and resume from your exact position when Telegram asks to slow down.
- **Automatic Verification Passes**: Waits for Telegram to settle after deletion, verifies zero messages remain (up to 3 **Verification Passes**), sweeps any stragglers, and reports any system/protected messages that cannot be removed.

### Browser Login & Multi-Account Support (`/login`)
- **QR Code & Phone Login**: Connect via Telegram QR login (`Settings → Devices`) or phone number, OTP code, and optional 2FA cloud password (with password hint display).
- **Selectable Credential Presets**: Choose **Telegram Web**, **Telegram Desktop**, **Custom** (bring your own API ID / API Hash), or an optional deploy-time **ChikaTG Default** preset configured via `.env`.
- **Top-Right Account Switcher**: Connect multiple **Account** sessions locally, switch between them cleanly, and toggle phone number visibility.

### Installable Offline-Capable PWA
- Pre-caches the app bundle and `@mtcute/wasm` SQLite runtime locally using `vite-plugin-pwa`.
- Uses `NetworkFirst` navigation caching paired with a `version.json` update check so an in-app banner prompts you when a new build ships.

### Roadmap
- **Sticker Pack Manager** (create, reorder, clean up, and manage custom sticker packs)
- **Additional Everyday Utilities** (bulk leave inactive groups, clean up old drafts, and more)

---

## Tech Stack

- **UI**: React 19, TypeScript, Tailwind CSS, React Router 7, Lucide Icons
- **Telegram Client**: `@mtcute/web` (`@mtcute/wasm`) + `uqr` (QR rendering)
- **Build & PWA**: Vite 8, `vite-plugin-pwa` (Workbox)
- **Testing**: Vitest, Testing Library, jsdom

---

## Local Development

```bash
npm install
```

### Optional Default API Credentials
ChikaTG works out of the box with built-in **Credential Presets** (`Telegram Web`, `Telegram Desktop`, or `Custom`). To also offer a **ChikaTG Default** preset at runtime, copy `.env.example` to `.env` and fill in your Telegram API credentials from [my.telegram.org](https://my.telegram.org):

```bash
cp .env.example .env
```

```env
VITE_API_ID=123456
VITE_API_HASH=your_api_hash_here
```

### Start Dev Server

Bind Vite to localhost (`127.0.0.1`) rather than exposing an unauthenticated dev server publicly:

```bash
npm run dev -- --host 127.0.0.1
```

### Verification Commands

```bash
npx tsc --noEmit
npm test
npm run build
```

You can preview the production PWA bundle locally (also bound to `127.0.0.1`) with:

```bash
npm run preview -- --host 127.0.0.1
```

---

## Privacy & Security

- **Zero backend servers**: Your browser connects directly to Telegram's edge servers.
- **Device-local storage**: Session keys and cached Group metadata stay inside your browser's local storage / IndexedDB. Signing out wipes the active Account's local session.

---

## Architecture & Docs

- [`GLOSSARY.md`](./GLOSSARY.md) — Shared domain terminology (`Account`, `Credential Preset`, `Group`, `Memo Card`, `Purge Run`, `Verification Pass`)
- [`AGENTS.md`](./AGENTS.md) — Contributor & agent invariants and verification checklist
- [`docs/adr/`](./docs/adr) — Architecture Decision Records:
  - [`0001-client-side-mtproto-indexeddb.md`](./docs/adr/0001-client-side-mtproto-indexeddb.md)
  - [`0002-on-demand-message-counting.md`](./docs/adr/0002-on-demand-message-counting.md)
  - [`0003-selectable-api-credential-presets.md`](./docs/adr/0003-selectable-api-credential-presets.md)
  - [`0004-network-first-pwa-versioning.md`](./docs/adr/0004-network-first-pwa-versioning.md)
