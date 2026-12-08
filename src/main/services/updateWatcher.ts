import { BrowserWindow, net } from 'electron'
import type { UpdateCheckEvent, UpdateCheckResult } from '@shared/types'
import { checkUpdates } from './updates'
import { notify } from './notificationCenter'

/** Checks the app and the list for updates every 2 minutes. */
const CHECK_INTERVAL_MS = 2 * 60 * 1000

let timer: NodeJS.Timeout | null = null
let inFlight: Promise<UpdateCheckResult> | null = null
let seenAppVersion: string | null = null
let seenCatalogVersion: string | null = null

export function startUpdateWatcher(): void {
  if (timer) return

  timer = setInterval(() => {
    // No network, no point waking up the updater.
    if (!net.isOnline()) return
    void checkUpdatesNow({ notify: true }).catch(() => undefined)
  }, CHECK_INTERVAL_MS)

  // Doesn't keep the process from exiting.
  timer.unref()
}

export function stopUpdateWatcher(): void {
  if (!timer) return
  clearInterval(timer)
  timer = null
}

/**
 * Runs an immediate check. It's used by the "Force an update check" button, the
 * tray and the automatic interval. Simultaneous calls share the same
 * promise so requests aren't duplicated.
 */
export function checkUpdatesNow(
  options: { notify?: boolean } = {}
): Promise<UpdateCheckResult> {
  if (inFlight) return inFlight

  const shouldNotify = options.notify ?? false

  inFlight = runUpdateCheck(shouldNotify).finally(() => {
    inFlight = null
  })

  return inFlight
}

/**
 * Marks versions as already seen (startup or manual check) so the same
 * update doesn't get announced twice.
 */
export function markUpdatesSeen(result: UpdateCheckResult): void {
  if (result.app.available && result.app.version) {
    seenAppVersion = result.app.version
  }

  if (result.catalog.available && !result.catalog.blocked && result.catalog.version) {
    seenCatalogVersion = result.catalog.version
  }
}

async function runUpdateCheck(shouldNotify: boolean): Promise<UpdateCheckResult> {
  const result = await checkUpdates()
  const hasNew = detectNew(result)

  if (hasNew && shouldNotify) {
    announce(result)
  }

  markUpdatesSeen(result)
  broadcast(result, hasNew)
  return result
}

function detectNew(result: UpdateCheckResult): boolean {
  const appVersion = result.app.available ? result.app.version : undefined
  const catalogVersion =
    result.catalog.available && !result.catalog.blocked
      ? result.catalog.version
      : undefined

  const newAppVersion = appVersion && appVersion !== seenAppVersion
  const newCatalogVersion = catalogVersion && catalogVersion !== seenCatalogVersion

  return Boolean(newAppVersion || newCatalogVersion)
}

function announce(result: UpdateCheckResult): void {
  const appVersion = result.app.available ? result.app.version : undefined
  const catalogVersion =
    result.catalog.available && !result.catalog.blocked
      ? result.catalog.version
      : undefined

  const newApp = Boolean(appVersion && appVersion !== seenAppVersion)
  const newCatalog = Boolean(catalogVersion && catalogVersion !== seenCatalogVersion)

  if (newApp && newCatalog) {
    notify({
      title: 'Updates available',
      body: `App ${appVersion} and list ${catalogVersion} are ready.`,
      tone: 'info',
      section: 'settings'
    })
    return
  }

  if (newApp && appVersion) {
    notify({
      title: 'App update available',
      body: `Version ${appVersion} is ready to download.`,
      tone: 'info',
      section: 'settings'
    })
  }

  if (newCatalog && catalogVersion) {
    notify({
      title: 'New items available',
      body: `List ${catalogVersion} is ready to update.`,
      tone: 'info',
      section: 'catalog'
    })
  }
}

function broadcast(result: UpdateCheckResult, hasNew: boolean): void {
  const payload: UpdateCheckEvent = { result, hasNew }

  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send('updates:checked', payload)
    }
  }
}
