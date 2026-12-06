import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { app, BrowserWindow, ipcMain, shell } from 'electron'
import type { AppInfo, Preferences } from '@shared/types'
import { getPreferences, savePreferences } from '../services/preferences'
import { listCatalog } from '../services/catalog'
import {
  findInstalled,
  isSafeExecutable,
  listInstalled,
  uninstallItem
} from '../services/installed'
import { cancelInstall, installItem, isInstalling } from '../services/downloads'
import { paths } from '../services/paths'
import {
  applyCatalogUpdate,
  checkUpdates,
  downloadAppUpdate,
  quitAndInstall,
  updateEvents
} from '../services/updates'

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

export function registerIpcHandlers(): void {
  ipcMain.handle('preferences:get', () => getPreferences())
  ipcMain.handle('preferences:save', (_event, input: Preferences) => savePreferences(input))

  ipcMain.handle('catalog:get', () => listCatalog())
  ipcMain.handle('catalog:refresh', () => listCatalog())
  ipcMain.handle('installed:list', () => listInstalled())

  ipcMain.handle('install:start', async (event, id: unknown) => {
    assertId(id)

    const [catalog, preferences] = await Promise.all([listCatalog(), getPreferences()])
    const item = catalog.items.find((entry) => entry.id === id)
    if (!item) throw new Error('Item não encontrado no catálogo.')

    if (item.install.type === 'script' && !preferences.allowScripts) {
      throw new Error(
        'Os scripts de instalação estão desativados. Ativa-os nas Definições.'
      )
    }

    const sender = event.sender
    await installItem(item, (progress) => {
      if (!sender.isDestroyed()) {
        sender.send('download:progress', progress)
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
        throw new Error('Executável inválido. Remove e instala o item novamente.')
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
      throw new Error('Espera que a instalação termine antes de remover.')
    }
    await uninstallItem(id)
  })

  ipcMain.handle('library:open', async () => {
    await mkdir(paths.library, { recursive: true })
    const error = await shell.openPath(paths.library)
    if (error) throw new Error(error)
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

  ipcMain.handle('updates:check', () => checkUpdates())
  ipcMain.handle('updates:download-app', () => downloadAppUpdate())
  ipcMain.handle('updates:quit-and-install', () => {
    quitAndInstall()
  })
  ipcMain.handle('updates:apply-catalog', () => applyCatalogUpdate())

  updateEvents.on('download-progress', (progress) => {
    broadcast('update:progress', progress)
  })
}

async function getInstalledEntry(id: string) {
  const installed = await listInstalled()
  const entry = findInstalled(installed, id)
  if (!entry) throw new Error('Item não está instalado.')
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
    throw new Error('Identificador inválido.')
  }
}
