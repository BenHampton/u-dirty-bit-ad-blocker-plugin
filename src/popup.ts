const toggleBtn = document.getElementById('toggle') as HTMLInputElement
const siteBtn = document.getElementById('siteToggle') as HTMLButtonElement
const counter = document.getElementById('counter') as HTMLDivElement
const statusEl = document.getElementById('status') as HTMLDivElement

let currentDomain: string | null = null
let statusTimer: ReturnType<typeof setTimeout> | null = null

function showStatus(msg: string, success = true): void {
  statusEl.textContent = msg
  statusEl.style.color = success ? '#00c853' : '#d50000'
  statusEl.classList.add('show')
  if (statusTimer) clearTimeout(statusTimer)
  statusTimer = setTimeout(() => statusEl.classList.remove('show'), 1500)
}

function updateToggleBtn(enabled: boolean): void {
  toggleBtn.checked = enabled
}

function updateSiteBtn(whitelist: string[]): void {
  if (!currentDomain) return
  const isWhitelisted = whitelist.includes(currentDomain)
  siteBtn.textContent = isWhitelisted ? 'Enable on This Site' : 'Disable on This Site'
}

function updateCounter(blocked: number): void {
  counter.textContent = `Blocked: ${blocked.toLocaleString()}`
}

// Read real blocked count from matched rules
async function loadBlockedCount(): Promise<void> {
  try {
    const result = await chrome.declarativeNetRequest.getMatchedRules()
    const count = result.rulesMatchedInfo?.length ?? 0
    updateCounter(count)
    chrome.storage.local.set({ blocked: count })
  } catch {
    // Fall back to stored value if API is unavailable
    chrome.storage.local.get({ blocked: 0 }, (data) => updateCounter(data.blocked as number))
  }
}

// Initial state load
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  try {
    currentDomain = new URL(tabs[0].url ?? '').hostname
  } catch {
    currentDomain = null
  }

  chrome.storage.local.get({ enabled: true, whitelist: [] }, (data) => {
    updateToggleBtn(data.enabled as boolean)
    updateSiteBtn(data.whitelist as string[])
  })
})

loadBlockedCount()

// Toggle global on/off
toggleBtn.onchange = () => {
  chrome.storage.local.get({ enabled: true }, (data) => {
    const newState = !(data.enabled as boolean)
    chrome.storage.local.set({ enabled: newState })
    updateToggleBtn(newState)
    showStatus(newState ? 'Plugin enabled' : 'Plugin disabled', newState)
  })
}

// Toggle current site whitelist
siteBtn.onclick = () => {
  if (!currentDomain) return

  chrome.storage.local.get({ whitelist: [] }, (data) => {
    let list = data.whitelist as string[]
    const isWhitelisted = list.includes(currentDomain!)

    if (isWhitelisted) {
      list = list.filter((d) => d !== currentDomain)
    } else {
      list = [...list, currentDomain!]
    }

    chrome.storage.local.set({ whitelist: list })
    updateSiteBtn(list)
    showStatus(isWhitelisted ? 'Blocking enabled' : 'Blocking disabled for this site', isWhitelisted)
  })
}

// Live updates while popup is open
chrome.storage.onChanged.addListener((changes) => {
  if ('blocked' in changes) {
    updateCounter((changes.blocked.newValue as number) ?? 0)
  }
  if ('enabled' in changes) {
    updateToggleBtn(changes.enabled.newValue as boolean)
  }
  if ('whitelist' in changes) {
    updateSiteBtn((changes.whitelist.newValue as string[]) ?? [])
  }
})
