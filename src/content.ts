import { STATIC_SELECTORS } from './constants'

interface ContentState {
  enabled: boolean
  whitelist: string[]
  cosmeticSelectors: string[]
}

let styleEl: HTMLStyleElement | null = null

function injectStyles(cosmeticSelectors: string[]): void {
  const allSelectors = [...STATIC_SELECTORS, ...cosmeticSelectors]
  const css = allSelectors.join(',\n') + ' { display: none !important; }'

  if (!styleEl) {
    styleEl = document.createElement('style')
    styleEl.id = '__u-dirty-bit__'
    ;(document.head || document.documentElement).appendChild(styleEl)
  }

  styleEl.textContent = css
}

function removeStyles(): void {
  if (styleEl) {
    styleEl.remove()
    styleEl = null
  }
}

// State cached in memory — read storage once on load
let state: ContentState = { enabled: true, whitelist: [], cosmeticSelectors: [] }

function applyState(): void {
  const domain = window.location.hostname
  const isWhitelisted = state.whitelist.some((d) => domain === d || domain.endsWith(`.${d}`))

  if (state.enabled && !isWhitelisted) {
    injectStyles(state.cosmeticSelectors)
  } else {
    removeStyles()
  }
}

// Initial load
chrome.storage.local.get(
  { enabled: true, whitelist: [], cosmeticSelectors: [] },
  (data) => {
    state = data as ContentState
    applyState()
  }
)

// Keep cache in sync with storage changes
chrome.storage.onChanged.addListener((changes) => {
  let changed = false

  if ('enabled' in changes) {
    state.enabled = changes.enabled.newValue as boolean
    changed = true
  }
  if ('whitelist' in changes) {
    state.whitelist = (changes.whitelist.newValue as string[]) ?? []
    changed = true
  }
  if ('cosmeticSelectors' in changes) {
    state.cosmeticSelectors = (changes.cosmeticSelectors.newValue as string[]) ?? []
    changed = true
  }

  if (changed) applyState()
})
