import { EventEmitter } from 'node:events'
import { app, net } from 'electron'
import { autoUpdater } from 'electron-updater'
import type {
  AppUpdateInfo,
  CatalogSnapshot,
  CatalogUpdateInfo,
  UpdateCheckResult,
  UpdateProgress
} from '@shared/types'
import { isNewerVersion } from '@shared/version'
import {
  applyUserCatalog,
  listCatalog,
  parseCatalog,
  type ParsedCatalog
} from './catalog'
import { paths, readJson } from './paths'

interface UpdateConfig {
  github: { owner: string; repo: string }
  catalogUrl: string
  checkTimeoutMs: number
}

const DEFAULT_CONFIG: UpdateConfig = {
  github: { owner: 'Mrzmiless', repo: 'zhub' },
  catalogUrl:
    'https://raw.githubusercontent.com/Mrzmiless/zhub/main/resources/catalog.json',
  checkTimeoutMs: 6000
}

export const updateEvents = new EventEmitter()

let configPromise: Promise<UpdateConfig> | null = null
let pendingCatalog: ParsedCatalog | null = null
let updaterReady = false

export async function checkUpdates(): Promise<UpdateCheckResult> {
  const [appInfo, catalogInfo] = await Promise.all([
    checkAppUpdate(),
    checkCatalogUpdate()
  ])

  return {
    checkedAt: new Date().toISOString(),
    app: appInfo,
    catalog: catalogInfo
  }
}

export async function downloadAppUpdate(): Promise<void> {
  if (!app.isPackaged) {
    throw new Error('As atualizações da app só estão disponíveis na versão instalada.')
  }

  ensureUpdater()
  await autoUpdater.downloadUpdate()
}

export function quitAndInstall(): void {
  ensureUpdater()
  autoUpdater.quitAndInstall(false, true)
}

export async function applyCatalogUpdate(): Promise<CatalogSnapshot> {
  if (!pendingCatalog) {
    throw new Error('Não há nenhuma atualização de lista pendente.')
  }

  if (
    pendingCatalog.minAppVersion &&
    isNewerVersion(pendingCatalog.minAppVersion, app.getVersion())
  ) {
    throw new Error(
      `Esta lista precisa do zhub ${pendingCatalog.minAppVersion} ou superior. Atualiza primeiro a app.`
    )
  }

  await applyUserCatalog(pendingCatalog)
  pendingCatalog = null
  return listCatalog()
}

async function checkAppUpdate(): Promise<AppUpdateInfo> {
  if (!app.isPackaged) {
    return {
      available: false,
      error: 'As atualizações da app só estão disponíveis na versão instalada.'
    }
  }

  ensureUpdater()

  try {
    const result = await autoUpdater.checkForUpdates()
    if (!result) return { available: false }

    const info = result.updateInfo
    return {
      available: isNewerVersion(info.version, app.getVersion()),
      version: info.version,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      releaseDate: info.releaseDate
    }
  } catch (error) {
    return { available: false, error: messageOf(error) }
  }
}

async function checkCatalogUpdate(): Promise<CatalogUpdateInfo> {
  pendingCatalog = null

  try {
    const config = await getConfig()
    const url = process.env['ZHUB_CATALOG_URL'] ?? config.catalogUrl
    validateRemoteUrl(url)

    const remote = await fetchJson(url, config.checkTimeoutMs)
    const parsed = parseCatalog(remote)
    if (!parsed) {
      return { available: false, error: 'A lista remota tem um formato inválido.' }
    }

    const current = await listCatalog()
    if (!isNewerVersion(parsed.version, current.version)) {
      return { available: false, version: parsed.version }
    }

    const blocked = parsed.minAppVersion
      ? isNewerVersion(parsed.minAppVersion, app.getVersion())
      : false

    pendingCatalog = parsed

    return {
      available: true,
      version: parsed.version,
      notes: parsed.notes,
      itemCount: parsed.items.length,
      minAppVersion: parsed.minAppVersion,
      blocked
    }
  } catch (error) {
    return { available: false, error: messageOf(error) }
  }
}

function ensureUpdater(): void {
  if (updaterReady) return
  updaterReady = true

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false

  autoUpdater.on('download-progress', (progress) => {
    const payload: UpdateProgress = {
      percent: Math.max(0, Math.min(100, Math.round(progress.percent))),
      transferred: progress.transferred,
      total: progress.total,
      bytesPerSecond: progress.bytesPerSecond
    }
    updateEvents.emit('download-progress', payload)
  })

  autoUpdater.on('error', (error) => {
    updateEvents.emit('error', messageOf(error))
  })

  autoUpdater.on('update-downloaded', () => {
    updateEvents.emit('downloaded')
  })
}

async function getConfig(): Promise<UpdateConfig> {
  if (!configPromise) {
    configPromise = loadConfig()
  }
  return configPromise
}

async function loadConfig(): Promise<UpdateConfig> {
  const raw = await readJson<unknown>(paths.appConfig, null)
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return DEFAULT_CONFIG
  }

  const record = raw as Record<string, unknown>
  const github =
    typeof record.github === 'object' && record.github !== null && !Array.isArray(record.github)
      ? (record.github as Record<string, unknown>)
      : {}

  const checkTimeoutMs =
    typeof record.checkTimeoutMs === 'number' &&
    record.checkTimeoutMs > 0 &&
    record.checkTimeoutMs <= 30000
      ? record.checkTimeoutMs
      : DEFAULT_CONFIG.checkTimeoutMs

  return {
    github: {
      owner:
        typeof github.owner === 'string' && github.owner.length > 0
          ? github.owner
          : DEFAULT_CONFIG.github.owner,
      repo:
        typeof github.repo === 'string' && github.repo.length > 0
          ? github.repo
          : DEFAULT_CONFIG.github.repo
    },
    catalogUrl:
      typeof record.catalogUrl === 'string' && record.catalogUrl.length > 0
        ? record.catalogUrl
        : DEFAULT_CONFIG.catalogUrl,
    checkTimeoutMs
  }
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await net.fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' }
    })

    if (!response.ok) {
      throw new Error(`O servidor respondeu com HTTP ${response.status}.`)
    }

    return await response.json()
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('A verificação da lista excedeu o tempo limite.')
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

function validateRemoteUrl(value: string): void {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('A URL da lista é inválida.')
  }

  const isLocalhost = ['localhost', '127.0.0.1'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(isLocalhost && url.protocol === 'http:')) {
    throw new Error('A lista tem de ser servida por HTTPS.')
  }
}

function normalizeReleaseNotes(value: unknown): string | undefined {
  if (typeof value === 'string') return value.slice(0, 4000)

  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === 'string') return entry
        if (
          typeof entry === 'object' &&
          entry !== null &&
          'note' in entry &&
          typeof (entry as { note?: unknown }).note === 'string'
        ) {
          return (entry as { note: string }).note
        }
        return ''
      })
      .filter((entry) => entry.length > 0)
      .join('\n')
      .slice(0, 4000)
  }

  return undefined
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}
