import type {
  Artifact,
  CatalogItem,
  CatalogSnapshot,
  InstallSpec,
  InstallType,
  ItemKind,
  LaunchSpec,
  ScriptShell
} from '@shared/types'
import { compareVersions } from '@shared/version'
import { paths, readJson, writeJsonAtomic } from './paths'

export interface ParsedCatalog {
  version: string
  updatedAt?: string
  notes?: string
  minAppVersion?: string
  items: CatalogItem[]
}

const KINDS: ItemKind[] = ['app', 'game', 'tool', 'pack']
const INSTALL_TYPES: InstallType[] = ['download', 'archive', 'script']
const SHELLS: ScriptShell[] = ['powershell', 'cmd']
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/
const TAG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/
const FILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._ ()-]{0,127}$/
const SCRIPT_EXTENSIONS = ['.ps1', '.cmd', '.bat']

const EMPTY_CATALOG: ParsedCatalog = { version: '0', items: [] }

/**
 * Devolve a lista mais recente entre o catálogo empacotado e o catálogo
 * atualizado pelo utilizador. Se a lista do utilizador estiver corrompida,
 * cai automaticamente para a versão empacotada.
 */
export async function listCatalog(): Promise<CatalogSnapshot> {
  const [bundled, user] = await Promise.all([
    readCatalogFile(paths.bundledCatalog),
    readCatalogFile(paths.userCatalog)
  ])

  let chosen: ParsedCatalog | null = bundled
  let source: CatalogSnapshot['source'] = 'bundled'

  if (user && (!bundled || compareVersions(user.version, bundled.version) >= 0)) {
    chosen = user
    source = 'user'
  }

  if (!chosen) return { ...EMPTY_CATALOG, source }

  return { ...chosen, source }
}

export async function readCatalogFile(file: string): Promise<ParsedCatalog | null> {
  const raw = await readJson<unknown>(file, null)
  if (raw === null) return null
  return parseCatalog(raw)
}

export function parseCatalog(raw: unknown): ParsedCatalog | null {
  // Compatibilidade com o formato antigo (array simples).
  if (Array.isArray(raw)) {
    return { version: '0', items: parseItems(raw) }
  }

  if (!isRecord(raw)) return null
  if (!isString(raw.version) || raw.version.length === 0 || raw.version.length > 40) return null
  if (!Array.isArray(raw.items)) return null

  return {
    version: raw.version,
    updatedAt: isString(raw.updatedAt) ? raw.updatedAt.slice(0, 40) : undefined,
    notes: isString(raw.notes) ? raw.notes.slice(0, 2000) : undefined,
    minAppVersion: isString(raw.minAppVersion)
      ? raw.minAppVersion.slice(0, 40)
      : undefined,
    items: parseItems(raw.items)
  }
}

/** Grava a lista aplicada, guardando a anterior como backup. */
export async function applyUserCatalog(catalog: ParsedCatalog): Promise<void> {
  const existing = await readJson<unknown>(paths.userCatalog, null)
  if (existing !== null) {
    await writeJsonAtomic(paths.catalogBackup, existing)
  }
  await writeJsonAtomic(paths.userCatalog, catalog)
}

function parseItems(raw: unknown[]): CatalogItem[] {
  const seen = new Set<string>()
  const items: CatalogItem[] = []

  for (const entry of raw) {
    const item = parseItem(entry)
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }

  return items
}

function parseItem(value: unknown): CatalogItem | null {
  if (!isRecord(value)) return null

  const {
    id,
    name,
    description,
    version,
    kind,
    author,
    tags,
    sizeBytes,
    artifact,
    install,
    launch
  } = value

  if (!isString(id) || !ID_PATTERN.test(id)) return null
  if (!isString(name) || name.length === 0 || name.length > 80) return null
  if (!isString(description) || description.length > 500) return null
  if (!isString(version) || version.length === 0 || version.length > 40) return null
  if (!isString(kind) || !KINDS.includes(kind as ItemKind)) return null

  const parsedArtifact = parseArtifact(artifact)
  if (!parsedArtifact) return null

  const parsedInstall = parseInstall(install)
  if (!parsedInstall) return null

  if (
    (parsedInstall.type === 'archive' || parsedInstall.type === 'script') &&
    !parsedArtifact.sha256
  ) {
    return null
  }

  if (
    parsedInstall.type === 'archive' &&
    !parsedArtifact.fileName.toLowerCase().endsWith('.zip')
  ) {
    return null
  }

  if (parsedInstall.type === 'script') {
    const extension = extensionOf(parsedArtifact.fileName)
    if (!SCRIPT_EXTENSIONS.includes(extension)) return null
    if (parsedInstall.shell === 'powershell' && extension !== '.ps1') return null
    if (parsedInstall.shell === 'cmd' && extension === '.ps1') return null
  }

  // Compatibilidade com `artifact.executable` do formato antigo.
  const legacyExecutable =
    isRecord(artifact) && isString(artifact.executable) ? artifact.executable : undefined
  const parsedLaunch = parseLaunch(
    launch === undefined && legacyExecutable ? { executable: legacyExecutable } : launch
  )
  if (launch !== undefined && parsedLaunch === null) return null

  return {
    id,
    name,
    description,
    version,
    kind: kind as ItemKind,
    author: isString(author) ? author.slice(0, 80) : undefined,
    tags: parseTags(tags),
    sizeBytes: typeof sizeBytes === 'number' && sizeBytes > 0 ? sizeBytes : undefined,
    artifact: parsedArtifact,
    install: parsedInstall,
    launch: parsedLaunch ?? undefined
  }
}

function parseArtifact(value: unknown): Artifact | null {
  if (!isRecord(value)) return null

  const { url, fileName, sha256 } = value
  if (!isString(url)) return null
  if (!isString(fileName) || !FILE_NAME_PATTERN.test(fileName)) return null
  if (sha256 !== undefined && (!isString(sha256) || !/^[a-f0-9]{64}$/i.test(sha256))) {
    return null
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(url)
  } catch {
    return null
  }

  const isLocalhost = ['localhost', '127.0.0.1'].includes(parsedUrl.hostname)
  if (parsedUrl.protocol !== 'https:' && !(isLocalhost && parsedUrl.protocol === 'http:')) {
    return null
  }

  return {
    url: parsedUrl.toString(),
    fileName,
    sha256: isString(sha256) ? sha256 : undefined
  }
}

function parseInstall(value: unknown): InstallSpec | null {
  if (value === undefined) return { type: 'download' }
  if (!isRecord(value)) return null

  const { type, shell, args } = value
  if (!isString(type) || !INSTALL_TYPES.includes(type as InstallType)) return null

  if (type !== 'script') {
    return { type: type as InstallType }
  }

  if (shell !== undefined && (!isString(shell) || !SHELLS.includes(shell as ScriptShell))) {
    return null
  }

  const parsedArgs = parseArgs(args)
  if (args !== undefined && parsedArgs === null) return null

  return {
    type: 'script',
    shell: isString(shell) ? (shell as ScriptShell) : undefined,
    args: parsedArgs && parsedArgs.length > 0 ? parsedArgs : undefined
  }
}

function parseLaunch(value: unknown): LaunchSpec | null | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) return null

  const { executable, args } = value
  if (!isValidRelativePath(executable)) return null

  const parsedArgs = parseArgs(args)
  if (args !== undefined && parsedArgs === null) return null

  return {
    executable,
    args: parsedArgs && parsedArgs.length > 0 ? parsedArgs : undefined
  }
}

function parseTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []

  return [
    ...new Set(
      value
        .filter((tag): tag is string => isString(tag))
        .map((tag) => tag.trim().toLowerCase())
        .filter((tag) => TAG_PATTERN.test(tag))
    )
  ].slice(0, 8)
}

function parseArgs(value: unknown): string[] | null {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 20) return null

  const args: string[] = []
  for (const entry of value) {
    if (!isString(entry) || entry.length > 200 || entry.includes('\0')) return null
    args.push(entry)
  }

  return args
}

function isValidRelativePath(value: unknown): value is string {
  if (!isString(value) || value.length === 0 || value.length > 160) return false
  if (value.includes('\0')) return false
  if (value.startsWith('/') || value.startsWith('\\')) return false
  if (/^[a-zA-Z]:/.test(value)) return false
  return !value.split(/[\\/]/).includes('..')
}

function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf('.')
  return index >= 0 ? fileName.slice(index).toLowerCase() : ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}
