# Selectable Production API Credential Presets Plus Custom Override

- Status: accepted

ChikaTG offers selectable production Credential Presets (`ChikaTG Default` when configured via `.env`, `Telegram Web`, `Telegram Desktop`) alongside a `Custom` option labeled `"Use custom if you want to be safe"` (with optional advanced connection metadata).

## Considered Options

- **Require every user to enter `api_id` and `api_hash` manually**: Rejected because non-technical users abandon login if forced to navigate `my.telegram.org` before trying the app.
- **Hardcode a single unchangeable key**: Rejected because power users and privacy-conscious users often prefer supplying their own credentials or choosing a well-known open-source client preset.

## Consequences

- First-time visitors land directly on QR login with a working default Credential Preset and can swap presets before authenticating.
- Public presets include matching `initConnectionOptions` (`deviceModel`, `systemVersion`, `appVersion`, `langPack`) so Telegram sees consistent client metadata.
