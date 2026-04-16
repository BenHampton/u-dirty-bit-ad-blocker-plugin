# U-DirtyBit-Ad-Blocker-Plugin

A browser extension that blocks ads and trackers at the network level using multiple filter lists, with cosmetic filtering and per-site controls. Built on Manifest V3 for Chrome and Firefox.

---

## Quick Start — Local Setup

### Chrome

1. Go to `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** → select the project folder
4. The U-DirtyBit icon appears in your toolbar

**After editing any file:** go back to `chrome://extensions/` and click the circular refresh icon on the U-DirtyBit card.

### Firefox

Firefox requires Manifest V2 — U-DirtyBit currently targets MV3 (Chrome). To run it temporarily in Firefox:

1. Go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on**
3. Select the `manifest.json` file inside the project folder
4. The extension loads until Firefox is closed (not persistent across restarts)

> For a persistent Firefox install, a MV2 port or a signed build via AMO (see Publishing below) is required.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Browser                                 │
│                                                                 │
│  ┌──────────────┐     chrome.storage      ┌─────────────────┐   │
│  │  background  │◄────────────────────────│    popup.js     │   │
│  │  (service    │─────────────────────────►  (popup.html)   │   │
│  │   worker)    │                         └─────────────────┘   │
│  │              │                                               │
│  │  • Fetches   │  declarativeNetRequest                        │
│  │    4 filter  │────────────────────────► Chrome Network       │
│  │    lists     │    (block/allow rules)   Layer — drops        │
│  │  • Parses &  │                          ad requests before   │
│  │    dedupes   │                          they load            │
│  │    rules     │                                               │
│  │  • Schedules │                                               │
│  │    daily     │  chrome.storage                               │
│  │    refresh   │────────────────────────► ┌─────────────────┐  │
│  └──────────────┘   (cosmeticSelectors,    │   content.js    │  │
│         ▲            enabled, whitelist)   │                 │  │
│         │                                  │  • Injects CSS  │  │
│  chrome.alarms                             │    to hide      │  │
│  (daily refresh,                           │    ad elements  │  │
│   retry backoff,                           │  • Reads state  │  │
│   blocked count)                           │    once on load │  │
│                                            └─────────────────┘  │
└─────────────────────────────────────────────────────────────────┘

Filter Lists (fetched daily, in parallel):
  ┌─────────────────┐  ┌──────────────────┐  ┌──────────────────┐  ┌─────────────────┐
  │   EasyList      │  │  EasyPrivacy     │  │ EasyList Cookie  │  │  Peter Lowe's   │
  │  (ads)          │  │  (trackers)      │  │ (cookie banners) │  │  (ad/malware)   │
  └─────────────────┘  └──────────────────┘  └──────────────────┘  └─────────────────┘
```

---

## How It Works

### Network Blocking — `background.js`

On install (and daily via `chrome.alarms`), the service worker fetches four filter lists in parallel and converts them into `declarativeNetRequest` dynamic rules:

- **Block rules** (`||domain^`) — drop requests to known ad domains before they leave the browser
- **Allow rules** (`@@||domain^`) — EasyList exception rules; take priority over block rules
- **Deduplication** — overlapping entries across lists are filtered out before applying
- **Rule cap** — Chrome limits dynamic rules to 5,000; rules are prioritised and sliced to fit
- **Retry logic** — on fetch failure, backs off at 5 min → 30 min → 1 hour without wiping existing rules
- **Whitelist** — per-site allow rules are stored in the reserved ID range (50000+) and synced separately

### Cosmetic Filtering — `content.js`

Some ads are embedded directly in page HTML and can't be blocked at the network level. The content script handles these by injecting a `<style>` tag at `document_start` with `display: none !important` for:

- **Static selectors** — broad attribute patterns like `[class*='ad']`, `[class*='banner']`, `iframe[src*='ads']`
- **EasyList cosmetic rules** — `##selector` entries parsed from the filter lists and stored in `chrome.storage`

The browser's CSS engine applies these rules to dynamically added elements automatically — no `MutationObserver` needed.

**Subdomain-aware whitelist:** if `example.com` is whitelisted, `www.example.com` and any subdomain are also covered.

### Popup — `popup.html` / `popup.js`

- **Toggle** — pill-style switch (green = enabled, red = disabled); persists to `chrome.storage` and immediately triggers rule updates via `storage.onChanged`
- **Site toggle** — disables blocking on the current domain only; stored in the whitelist array
- **Blocked counter** — reads `declarativeNetRequest.getMatchedRules()` on open; updates live while the popup is open via `storage.onChanged`
- **Status messages** — fade-in/out confirmation for toggle actions; green for enabled states, red for disabled

---

## Project Structure

```
u-dirty-bit-ad-blocker-plugin/
├── manifest.json      # MV3 extension manifest — permissions, entry points
├── background.js      # Service worker — filter list fetching, rule management, alarms
├── content.js         # Injected into every page — cosmetic CSS filtering
├── popup.html         # Extension popup — markup and styles
├── popup.js           # Popup logic — toggle, whitelist, live counter
├── icon.png           # Extension icon (128x128)
├── privacy-policy.md  # Privacy policy
├── Backlog.md         # Planned future improvements
└── specs/
    └── spec1.md       # Planning notes
```

---

## Debugging

| Component | How to access |
|---|---|
| `background.js` | `chrome://extensions/` → **Service Worker** link on the U-DirtyBit card |
| `content.js` | DevTools on any page → **Console** (filter by extension) |
| `popup.js` | Right-click the extension icon → **Inspect** |

---

## Publishing

### Chrome Web Store

**1. Developer account**
- Go to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
- Sign in with a Google account and pay the one-time **$5 registration fee**

**2. Prepare the zip**
- Select all files in the project folder (do not zip the folder itself — zip the contents)
- Ensure `manifest.json` is at the root of the zip

**3. Upload**
- In the dashboard, click **New Item** and upload the `.zip`
- Fill in the store listing:
  - **Name:** U-DirtyBit
  - **Category:** Productivity
  - **Description:** Blocks ads and trackers using EasyList, EasyPrivacy, EasyList Cookie, and Peter Lowe's filter lists. Network-level blocking via declarativeNetRequest with cosmetic filtering for embedded ads.

**4. Permissions justification** (required during submission)

| Permission | Reason |
|---|---|
| `declarativeNetRequest` | Blocks ad network requests before they load |
| `declarativeNetRequestFeedback` | Reads matched rule counts for the blocked counter |
| `storage` | Persists enabled state, whitelist, and last fetch timestamp |
| `alarms` | Schedules daily filter list updates and retry backoff |
| `tabs` | Reads current tab URL for per-site whitelist |
| `host_permissions: <all_urls>` | Required for content script injection and per-site blocking |

**5. Privacy policy**
Link to your hosted `privacy-policy.md`. The extension collects no user data — all state is local.

**6. Submit**
Click **Submit for review**. Initial review typically takes 1–3 business days.

---

### Firefox Add-on Store (AMO)

> **Note:** U-DirtyBit targets MV3, which Firefox supports from version 109+. Some MV3 APIs (e.g. `declarativeNetRequest`) have partial support — test thoroughly before submitting.

**1. Developer account**
- Go to [addons.mozilla.org/developers](https://addons.mozilla.org/en-US/developers/)
- Create a Firefox account if you don't have one (free)

**2. Add a browser_specific_settings key to manifest.json**
Firefox requires an explicit extension ID:
```json
"browser_specific_settings": {
  "gecko": {
    "id": "u-dirty-bit@yourdomain.com",
    "strict_min_version": "109.0"
  }
}
```

**3. Prepare the zip**
Same as Chrome — zip the contents of the project folder, not the folder itself.

**4. Upload**
- Go to **Submit a New Add-on** on AMO
- Choose **On this site** for listed distribution (public) or **By myself** for unlisted (manual installs only)
- Upload the `.zip`

**5. Source code submission**
AMO requires submitting source code separately if your extension uses any build step. Since U-DirtyBit has no build step, the uploaded zip is the source — select **No** when asked if you use build tools.

**6. Fill the listing**
- **Name:** U-DirtyBit
- **Category:** Privacy & Security
- **Description:** same as Chrome listing

**7. Review**
AMO review can take anywhere from a few days to a few weeks depending on queue volume. Extensions with broad `host_permissions` (like `<all_urls>`) receive closer scrutiny — the permissions justification table above applies here too.

---

## Known Limitations

- Chrome's dynamic rule cap is 5,000 — filter lists contain far more rules; only the highest-priority 5,000 are loaded (see Backlog for static ruleset approach)
- All icon sizes reference the same `icon.png` — properly sized exports (16/32/48/128px) are recommended before publishing
- Firefox MV3 support is partial — verify `declarativeNetRequest` behaviour before an AMO submission
- Scriptlet injection (used by uBlock Origin to bypass anti-adblock scripts) is not implemented

---

## License

MIT
