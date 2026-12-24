# Ask and AI

## Ask a question
Screens: /(tabs)/ask, /ai, /chat/[id], /ai-limit
Must hold: works without AI, never invents a number, never sends without a yes.

- [test] Nothing leaves the phone without consent, per provider · test: drops every third-party provider without consent
- [test] Offline: says so, still answers what it can · test: offline skips remaining network providers
- [test] The provider is slow or down: the next one, then plain rules · test: times out a slow provider and moves on
- [test] A change to a routine is shown first · test: proposes a change to their own routine without writing anything
- [phone] A long answer while the phone is locked and unlocked · last: never

## Choose what AI may use
Screens: /ai-consent, /ai-settings, /ai-data-use, /ai-memory, /connect-ai
- [walk] Every AI screen opens for someone who said no · walk: screens-1 · walk: screens-2 · walk: screens-3
- [test] The log says what was sent and to whom · test: records only attempts that reached a provider
