# ChikaTG

ChikaTG is a 100% browser-based Telegram utility suite that lets everyday users perform bulk cleanup and account management tasks directly from their device with no backend server.

## Language

**Account**:
A Telegram account connected locally in ChikaTG, bound to a Credential Preset and isolated local storage.
_Avoid_: session, profile, user

**Credential Preset**:
A named Telegram API ID and API Hash pairing (built-in or custom) used to connect an Account.
_Avoid_: API config, app key, connection profile

**Group**:
A Telegram Basic Group, Supergroup, or Forum Supergroup eligible for message purging, excluding private chats, bots, and broadcast channels.
_Avoid_: chat, dialog, channel

**Memo Card**:
The focused inspection and action panel opened for a single Group, displaying its details, the active Account's sent message count, and purge controls.
_Avoid_: group modal, info popup, detail sheet

**Purge Run**:
One execution of deleting all messages authored by the active Account in a specific Group, progressing through batch deletion, verification, and summary.
_Avoid_: delete job, cleanup task, batch wipe

**Verification Pass**:
A post-deletion search confirming zero messages remain from the active Account in a Group, triggering a follow-up deletion pass if stragglers remain.
_Avoid_: final check, recount loop
