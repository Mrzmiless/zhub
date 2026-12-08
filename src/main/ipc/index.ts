import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { app, BrowserWindow, ipcMain, shell } from 'electron'
import type { AppInfo, NotificationInput, NotificationTone, Preferences } from '@shared/types'
import { getPreferences, savePreferences } from '../services/preferences'
import { listCatalog } from '../services/catalog'
import {
  findInstalled,
  isSafeExecutable,
  listInstalled,
  uninstallItem
} from '../services/installed'
import { cancelInstall, installItem, isInstalling } from '../services/downloads'
import {
  copyCatalogToClipboard,
  isAdminConfigured,
  saveCatalogFile,
  validateCatalogForAdmin,
  verifyAdminPassword
} from '../services/admin'
import { dismissAllNotifications, notify } from '../services/notificationCenter'
import { paths } from '../services/paths'
import {
  applyCatalogUpdate,
  downloadAppUpdate,
  quitAndInstall,
  updateEvents
} from '../services/updates'
import { checkUpdatesNow } from '../services/updateWatcher'

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

export function registerIpcHandlers(): void {
  ipcMain.on('app:version', (event) => {
    event.returnValue = app.getVersion()
  })

  ipcMain.handle('preferences:get', () => getPreferences())
  ipcMain.handle('preferences:save', async (_event, input: Preferences) => {
    const saved = await savePreferences(input)
    // Switching to legacy means the custom popups should get out of the way.
    if (saved.useLegacyNotifications) dismissAllNotifications()
    return saved
  })

  ipcMain.handle('catalog:get', () => listCatalog())
  ipcMain.handle('catalog:refresh', () => listCatalog())
  ipcMain.handle('installed:list', () => listInstalled())

  ipcMain.handle('install:start', async (event, id: unknown) => {
    assertId(id)

    const [catalog, preferences] = await Promise.all([listCatalog(), getPreferences()])
    const item = catalog.items.find((entry) => entry.id === id)
    if (!item) throw new Error('Item not found in the catalog.')

    if (item.install.type === 'script' && !preferences.allowScripts) {
      throw new Error(
        'Install scripts are off. Turn them on in Settings.'
      )
    }

    const sender = event.sender
    let started = false
    let settled = false

    await installItem(item, (progress) => {
      if (!sender.isDestroyed()) {
        sender.send('download:progress', progress)
      }

      if (!started) {
        started = true
        notify({
          title: 'Download started',
          body: `${item.name} is downloading.`,
          tone: 'info',
          section: 'downloads'
        })
      }

      if (progress.state === 'done' && !settled) {
        settled = true
        notify({
          title: 'Download complete',
          body: `${item.name} is ready to open.`,
          tone: 'success',
          section: 'installed'
        })
      } else if (progress.state === 'error' && !settled) {
        settled = true
        notify({
          title: 'Download failed',
          body: `${item.name}: ${progress.error ?? 'unknown error'}`,
          tone: 'error',
          section: 'downloads'
        })
      }
    })
  })

  ipcMain.handle('install:cancel', (_event, id: unknown) => {
    assertId(id)
    cancelInstall(id)
  })

  ipcMain.handle('installed:launch', async (_event, id: unknown) => {
    assertId(id)
    const entry = await getInstalledEntry(id)

    if (entry.executablePath) {
      if (!isSafeExecutable(entry.dir, entry.executablePath)) {
        throw new Error('Invalid executable. Remove and reinstall the item.')
      }

      await spawnDetached(
        entry.executablePath,
        entry.launchArgs ?? [],
        dirname(entry.executablePath)
      )
      return
    }

    const error = await shell.openPath(entry.dir)
    if (error) throw new Error(error)
  })

  ipcMain.handle('installed:reveal', async (_event, id: unknown) => {
    assertId(id)
    const entry = await getInstalledEntry(id)

    if (entry.executablePath && isSafeExecutable(entry.dir, entry.executablePath)) {
      shell.showItemInFolder(entry.executablePath)
      return
    }

    const error = await shell.openPath(entry.dir)
    if (error) throw new Error(error)
  })

  ipcMain.handle('installed:uninstall', async (_event, id: unknown) => {
    assertId(id)
    if (isInstalling(id)) {
      throw new Error('Wait for the install to finish before removing.')
    }
    await uninstallItem(id)
  })

  ipcMain.handle('library:open', async () => {
    await mkdir(paths.library, { recursive: true })
    const error = await shell.openPath(paths.library)
    if (error) throw new Error(error)
  })

  ipcMain.handle('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.handle('window:toggle-maximize', (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return

    if (window.isMaximized()) {
      window.unmaximize()
    } else {
      window.maximize()
    }
  })

  ipcMain.handle('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.handle('window:is-maximized', (event) => {
    return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
  })

  ipcMain.handle(
    'app:info',
    async (): Promise<AppInfo> => {
      const catalog = await listCatalog()
      return {
        appVersion: app.getVersion(),
        electronVersion: process.versions.electron,
        platform: process.platform,
        catalogVersion: catalog.version,
        catalogSource: catalog.source
      }
    }
  )

  ipcMain.handle('notifications:show', (_event, input: unknown) => {
    if (!isNotificationInput(input)) throw new Error('Invalid notification.')
    notify(input)
  })

  ipcMain.handle('notifications:test', (_event, tone: unknown) => {
    const testTone: NotificationTone =
      tone === 'success' || tone === 'error' ? tone : 'info'

    notify({
      title:
        testTone === 'success'
          ? 'Success notification'
          : testTone === 'error'
            ? 'Error notification'
            : 'Info notification',
      body: 'Notifications are working. Click to open Settings.',
      tone: testTone,
      section: 'settings'
    })
  })

  ipcMain.handle('updates:check', () => checkUpdatesNow())
  ipcMain.handle('updates:download-app', () => downloadAppUpdate())
  ipcMain.handle('updates:quit-and-install', () => {
    quitAndInstall()
  })
  ipcMain.handle('updates:apply-catalog', () => applyCatalogUpdate())

  ipcMain.handle('admin:is-configured', () => isAdminConfigured())
  ipcMain.handle('admin:unlock', (_event, password: unknown) => {
    if (typeof password !== 'string') return false
    return verifyAdminPassword(password)
  })
  ipcMain.handle('admin:validate-catalog', (_event, raw: unknown) =>
    validateCatalogForAdmin(raw)
  )
  ipcMain.handle('admin:save-catalog', (_event, content: unknown) => {
    if (typeof content !== 'string') throw new Error('Invalid content.')
    return saveCatalogFile(content)
  })
  ipcMain.handle('admin:copy-catalog', (_event, content: unknown) => {
    if (typeof content !== 'string') throw new Error('Invalid content.')
    copyCatalogToClipboard(content)
  })

  updateEvents.on('download-progress', (progress) => {
    broadcast('update:progress', progress)
  })
}

async function getInstalledEntry(id: string) {
  const installed = await listInstalled()
  const entry = findInstalled(installed, id)
  if (!entry) throw new Error("Item isn't installed.")
  return entry
}

function spawnDetached(executable: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    })

    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(channel, payload)
    }
  }
}

function assertId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new Error('Invalid identifier.')
  }
}

function isNotificationInput(value: unknown): value is NotificationInput {
  if (!value || typeof value !== 'object') return false
  return typeof (value as NotificationInput).body === 'string'
}
