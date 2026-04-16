i am in the current project, i want to build a chrome plugin that is an add blocker. im trying to make a "small" uBlock Origin for chrome. take a look at the code and suggest anything that can me improved or cleaned up.

---

## Planning Q & A

**Q1: The `setInterval` in `background.js` is used to auto-update rules every 24 hours — but Chrome MV3 service workers shut down after a few seconds of inactivity, so that interval never fires reliably. Would you like to replace it with `chrome.alarms`?**
A: Yes. Best solution: use `chrome.alarms.create` with a `periodInMinutes` of 1440 (24 hours). Register the alarm on `onInstalled` and listen with `chrome.alarms.onAlarm`.

**Q2: `chrome.storage.onChanged.addListener(updateRules)` triggers a full EasyList re-fetch on any storage change. Should this be scoped so it only re-runs when `enabled` changes?**
A: Yes. Best solution: split into three behaviors — (1) `enabled` change toggles existing rules on/off without re-fetching, (2) `whitelist` change adds/removes a high-priority `allow` rule per domain in `declarativeNetRequest`, (3) EasyList re-fetch only on `chrome.alarms.onAlarm` or `onInstalled`.

**Q3: The `MutationObserver` in `content.js` fires a storage read on every DOM change. Is debouncing + caching the right fix?**
A: Best solution: replace `MutationObserver` + DOM node removal entirely with CSS injection (`display: none !important`). The browser's CSS engine applies rules to new elements automatically — no observer needed, no repeated storage reads, less page breakage. Same approach uBlock Origin uses for cosmetic filtering.

**Q4: `alert('Site setting updated!')` is blocked in MV3 extension popups. What should replace it?**
A: Best solution: inline status text in the popup that fades out after 1 second — the same pattern uBlock Origin uses. Gives clear feedback without blocking the UI.

**Q5: The `siteToggle` button always says "Toggle This Site" regardless of whitelist state. Should it reflect current state?**
A: Yes. Best solution: button reads current whitelist state on load and after every toggle, showing "Disable on This Site" or "Enable on This Site" so the user always knows what will happen before clicking.

**Q6: The blocked counter polls storage every 1 second. Is there a better solution?**
A: Yes. Best solution: the deeper issue is that `onRuleMatchedDebug` only fires in developer mode and never in production. Fix: add `declarativeNetRequestFeedback` permission and use `chrome.declarativeNetRequest.getMatchedRules()` for an accurate production count. Use `chrome.storage.onChanged` scoped to `blocked` in the popup for live updates while open.

**Q7: The manifest only has a 16px icon. Should multiple sizes be added?**
A: Best solution: update `manifest.json` to declare all four standard Chrome icon sizes (16, 32, 48, 128) under both `icons` and `action.default_icon`, all pointing to the existing `icon.png` for now. This ensures Chrome uses the correct key for each context (toolbar, extensions page, store listing) even if the image is scaled, and makes it easy to swap in properly sized assets later.

**Q8: There's no error handling if the EasyList fetch fails. What's the best solution?**
A: Best solution: (1) never wipe existing rules unless a successful update replaces them, (2) store last successful fetch timestamp and skip re-fetch if it was recent, (3) retry with exponential backoff (5 min → 30 min → 1 hour) on failure before waiting for the next daily alarm.

**Q9: Only `||domain^` rules are parsed from EasyList. Should other rule types be handled?**
A: Best solution — handle all relevant rule types to match uBlock Origin behavior:
- `||domain^` — network block rules (existing)
- `@@||domain^` — exception/allow rules
- Basic path filters e.g. `||domain/path^`
- Cosmetic filter rules (`##selector`) — extracted and injected as CSS in the content script
- Skip comment lines (`!`) and unsupported syntax gracefully

---

## Summary of Every Change Made

### `manifest.json`
- Add `alarms` permission (required for `chrome.alarms`)
- Add `declarativeNetRequestFeedback` permission (required for `getMatchedRules()` in production)
- Declare all four standard icon sizes (16, 32, 48, 128) under `icons` and `action.default_icon`, all pointing to `icon.png`

### `background.js`
- **Replace `setInterval`** with `chrome.alarms.create` for daily EasyList updates — service workers cannot keep `setInterval` alive
- **Fix `chrome.storage.onChanged` listener** — split into targeted handlers:
  - `enabled` change: toggle existing rules on/off without re-fetching
  - `whitelist` change: add/remove high-priority `allow` rules per domain in `declarativeNetRequest`
  - EasyList re-fetch: only on `chrome.alarms.onAlarm` or `onInstalled`
- **Add error handling with exponential backoff** — retry after 5 min, 30 min, 1 hour on failure; never wipe existing rules on failure; store last successful fetch timestamp
- **Parse more EasyList rule types**:
  - `||domain^` — network block rules (existing)
  - `@@||domain^` — exception/allow rules (new)
  - Basic path filters e.g. `||domain/path^` (new)
  - Cosmetic filter rules (`##selector`) — extracted and stored for content script CSS injection (new)
  - Gracefully skip comment lines and unsupported syntax
- **Remove `onRuleMatchedDebug`** — dev-only API, never fires in production
- **Add blocked counter via `getMatchedRules()`** — accurate count that works in production; persist to `chrome.storage.local` for the popup to read

### `content.js`
- **Remove `MutationObserver`** entirely — no longer needed
- **Remove DOM node deletion** — replaced with CSS injection
- **Inject a `<style>` block** with `display: none !important` for all ad selectors — browser CSS engine handles new elements automatically
- **Read storage once on load** — cache `enabled` and `whitelist` state in memory
- **Listen for `chrome.storage.onChanged`** to update cached state without re-querying storage
- **Include EasyList cosmetic selectors** — content script receives `##` cosmetic rules from background and includes them in the injected stylesheet

### `popup.js`
- **Remove `setInterval` polling** — replaced with `chrome.storage.onChanged` listener scoped to `blocked` key
- **Use `getMatchedRules()` on open** — read real blocked count when popup opens
- **Replace `alert()`** with inline status text that fades out after 1 second
- **Update `siteToggle` button dynamically** — on load and after every toggle, set button text to "Disable on This Site" or "Enable on This Site" based on current whitelist state
- **Fix `updateUI`** to correctly reflect blocked count and whitelist state together

### `popup.html`
- Add a `<div id="status">` element for the fade-out status message
- Add CSS for the fade-out animation on the status element
