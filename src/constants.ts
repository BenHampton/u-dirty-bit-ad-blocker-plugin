export const FILTER_LISTS: string[] = [
  'https://easylist.to/easylist/easylist.txt',
  'https://easylist.to/easylist/easyprivacy.txt',
  'https://easylist.to/easylist/easylist_cookie.txt',
  'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext',
]

export const ALARM_NAME = 'easylist-update' as const
export const ALARM_RETRY = 'easylist-retry' as const
export const ALARM_BLOCKED_REFRESH = 'blocked-count-refresh' as const

export const RETRY_DELAYS: number[] = [5, 30, 60] // minutes

export const STATIC_SELECTORS: string[] = [
  "[id*='ad']",
  "[class*='ad']",
  "[class*='banner']",
  "[class*='sponsor']",
  '[data-ad]',
  "iframe[src*='ads']",
]

export const WHITELIST_ID_OFFSET = 50000
export const DYNAMIC_RULE_LIMIT = 5000
