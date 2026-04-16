import {
  FILTER_LISTS,
  ALARM_NAME,
  ALARM_RETRY,
  ALARM_BLOCKED_REFRESH,
  RETRY_DELAYS,
  WHITELIST_ID_OFFSET,
  DYNAMIC_RULE_LIMIT,
} from './constants'

type UnindexedRule = Omit<chrome.declarativeNetRequest.Rule, 'id'>

interface ParseResult {
  allowRules: UnindexedRule[]
  networkRules: UnindexedRule[]
  cosmeticSelectors: string[]
}

const RESOURCE_TYPES = [
  'script',
  'image',
  'xmlhttprequest',
  'sub_frame',
] as chrome.declarativeNetRequest.ResourceType[]

// Parse a filter list into unindexed rules and cosmetic selectors (no IDs assigned yet)
function parseEasyList(text: string): ParseResult {
  const networkRules: UnindexedRule[] = []
  const allowRules: UnindexedRule[] = []
  const cosmeticSelectors: string[] = []

  for (let line of text.split('\n')) {
    line = line.trim()

    // Skip comments and empty lines
    if (!line || line.startsWith('!') || line.startsWith('[')) continue

    // Cosmetic filter rules: ##selector
    if (line.includes('##')) {
      const parts = line.split('##')
      if (parts.length === 2 && parts[1]) {
        cosmeticSelectors.push(parts[1])
      }
      continue
    }

    // Exception rules: @@||domain^
    if (line.startsWith('@@||') && line.endsWith('^')) {
      const domain = line.slice(4, -1)
      if (domain && !domain.includes('/') && !domain.includes('*')) {
        allowRules.push({
          priority: 2,
          action: { type: 'allow' as chrome.declarativeNetRequest.RuleActionType },
          condition: { urlFilter: `||${domain}^`, resourceTypes: RESOURCE_TYPES },
        })
      }
      continue
    }

    // Block rules: ||domain^ or ||domain/path^
    if (line.startsWith('||') && line.endsWith('^')) {
      const filter = line.slice(2, -1)
      if (!filter || filter.includes('$') || filter.includes('*')) continue

      networkRules.push({
        priority: 1,
        action: { type: 'block' as chrome.declarativeNetRequest.RuleActionType },
        condition: { urlFilter: `||${filter}^`, resourceTypes: RESOURCE_TYPES },
      })
    }
  }

  return { allowRules, networkRules, cosmeticSelectors }
}

// Fetch all filter lists in parallel and update declarativeNetRequest rules
async function fetchAndUpdateRules(): Promise<void> {
  const { enabled } = await chrome.storage.local.get({ enabled: true })
  if (!enabled) return

  const responses = await Promise.all(FILTER_LISTS.map((url) => fetch(url)))
  for (const res of responses) {
    if (!res.ok) throw new Error(`Fetch failed: ${res.url} ${res.status}`)
  }

  const texts = await Promise.all(responses.map((res) => res.text()))
  const parsed = texts.map(parseEasyList)

  // Merge all lists, deduplicate by urlFilter, then assign sequential IDs
  const seenFilters = new Set<string>()
  const allAllowRules: UnindexedRule[] = []
  const allBlockRules: UnindexedRule[] = []
  const allCosmeticSelectors: string[] = []

  for (const { allowRules, networkRules, cosmeticSelectors } of parsed) {
    for (const rule of allowRules) {
      const key = rule.condition.urlFilter
      if (key && !seenFilters.has(key)) {
        seenFilters.add(key)
        allAllowRules.push(rule)
      }
    }
    for (const rule of networkRules) {
      const key = rule.condition.urlFilter
      if (key && !seenFilters.has(key)) {
        seenFilters.add(key)
        allBlockRules.push(rule)
      }
    }
    allCosmeticSelectors.push(...cosmeticSelectors)
  }

  // Allow rules first so they take precedence; slice to Chrome's dynamic rule cap
  const combined = [...allAllowRules, ...allBlockRules].slice(0, DYNAMIC_RULE_LIMIT)
  const rules: chrome.declarativeNetRequest.Rule[] = combined.map((rule, i) => ({
    ...rule,
    id: i + 1,
  }))

  const existing = await chrome.declarativeNetRequest.getDynamicRules()
  const existingIds = existing.filter((r) => r.id < WHITELIST_ID_OFFSET).map((r) => r.id)

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existingIds,
    addRules: rules,
  })

  await chrome.storage.local.set({
    cosmeticSelectors: allCosmeticSelectors,
    lastFetch: Date.now(),
    retryCount: 0,
  })
}

// Fetch with exponential backoff on failure — never wipes existing rules
async function updateRulesWithBackoff(): Promise<void> {
  try {
    await fetchAndUpdateRules()
  } catch {
    const { retryCount = 0 } = await chrome.storage.local.get({ retryCount: 0 })
    const delayMinutes = RETRY_DELAYS[retryCount] ?? null

    if (delayMinutes !== null) {
      await chrome.storage.local.set({ retryCount: retryCount + 1 })
      chrome.alarms.create(ALARM_RETRY, { delayInMinutes: delayMinutes })
    }
  }
}

// Toggle all dynamic rules on or off without re-fetching
async function setRulesEnabled(enabled: boolean): Promise<void> {
  if (enabled) {
    const existing = await chrome.declarativeNetRequest.getDynamicRules()
    if (existing.length === 0) {
      await updateRulesWithBackoff()
    }
  } else {
    const existing = await chrome.declarativeNetRequest.getDynamicRules()
    const ids = existing.map((r) => r.id)
    if (ids.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: ids })
    }
  }
}

// Add or remove high-priority allow rules for whitelisted domains
async function syncWhitelistRules(whitelist: string[]): Promise<void> {
  const existing = await chrome.declarativeNetRequest.getDynamicRules()
  const whitelistIds = existing.filter((r) => r.id >= WHITELIST_ID_OFFSET).map((r) => r.id)

  const newWhitelistRules: chrome.declarativeNetRequest.Rule[] = whitelist.map((domain, i) => ({
    id: WHITELIST_ID_OFFSET + i,
    priority: 10,
    action: { type: 'allow' as chrome.declarativeNetRequest.RuleActionType },
    condition: {
      urlFilter: `||${domain}^`,
      resourceTypes: [...RESOURCE_TYPES, 'main_frame'] as chrome.declarativeNetRequest.ResourceType[],
    },
  }))

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: whitelistIds,
    addRules: newWhitelistRules,
  })
}

// Update blocked count from matched rules and persist to storage
async function refreshBlockedCount(): Promise<void> {
  try {
    const result = await chrome.declarativeNetRequest.getMatchedRules()
    const count = result.rulesMatchedInfo?.length ?? 0
    await chrome.storage.local.set({ blocked: count })
    chrome.action.setBadgeText({ text: count > 0 ? count.toString() : '' })
    chrome.action.setBadgeBackgroundColor({ color: '#e53935' })
  } catch {
    // getMatchedRules requires declarativeNetRequestFeedback — silently skip if unavailable
  }
}

// Listen for storage changes — scoped to relevant keys only
chrome.storage.onChanged.addListener((changes) => {
  if ('enabled' in changes) {
    setRulesEnabled(changes.enabled.newValue as boolean)
  }
  if ('whitelist' in changes) {
    syncWhitelistRules((changes.whitelist.newValue as string[]) ?? [])
  }
})

// Handle alarms
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME || alarm.name === ALARM_RETRY) {
    updateRulesWithBackoff()
  } else if (alarm.name === ALARM_BLOCKED_REFRESH) {
    refreshBlockedCount()
  }
})

// Init on install
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.set({
    enabled: true,
    blocked: 0,
    whitelist: [],
    cosmeticSelectors: [],
    lastFetch: 0,
    retryCount: 0,
  })

  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1440 })

  await updateRulesWithBackoff()
})

// Refresh blocked count periodically while the service worker is alive
chrome.alarms.create(ALARM_BLOCKED_REFRESH, { periodInMinutes: 1 })
