# On-Demand Message Counting Inside Memo Cards

- Status: accepted

ChikaTG loads eligible Groups via `iterDialogs` without querying sent message counts upfront, deferring `searchMessages({ chatId, fromUser: 'me', limit: 1 })` until the user opens a specific Group's Memo Card.

## Considered Options

- **Upfront count hydration across all Groups**: Rejected because Telegram has no batch count field in `getDialogs`; firing dozens or hundreds of `messages.search` RPCs on page load causes severe `FLOOD_WAIT` penalties and slows down list rendering.
- **On-demand counting on Memo Card open**: Chosen so the Group list loads quickly and users only trigger a single search query for the Group they actually inspect.

## Consequences

- Group cards show Group metadata (title, username, type badge, member count if present, archive status) rather than message counts.
- Opening a Memo Card displays a `DashRing` spinner while fetching the exact count for that Group, with a manual refresh trigger.
