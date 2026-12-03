# Pure Browser-Side MTProto with Per-Account IndexedDB Storage

- Status: accepted

ChikaTG runs `@mtcute/web` (`TelegramClient`) directly inside the user's browser with zero backend servers, storing each connected Account in an isolated IndexedDB database (`chikatg:<accountId>`) with `disableUpdates: true`.

## Considered Options

- **Backend proxy server holding sessions**: Rejected because users should never have to trust a third-party server with Telegram auth keys, and static hosting keeps deployment free and zero-maintenance.
- **Browser-side `@mtcute/web` with per-Account IndexedDB**: Chosen so all credentials, auth keys, and message operations stay exclusively on the user's device while supporting multiple Accounts without collisions.

## Consequences

- Switching Accounts cleanly resolves or instantiates an isolated client instance per `accountId`.
- `disableUpdates: true` avoids unnecessary background update-loop traffic while still allowing `signInQr` (which subscribes directly to `onServerUpdate`).
