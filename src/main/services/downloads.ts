import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { access, mkdir, rename, rm } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import type { TransformCallback } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { net } from 'electron'
import extract from 'extract-zip'
import type {
  CatalogItem,
  DownloadProgress,
  DownloadState,
  ScriptShell
} from '@shared/types'
import { addInstalled, joinInside } from './installed'
import { paths } from './paths'

const EXECUTABLE_KINDS = new Set(['app', 'game', 'tool'])
const SCRIPT_EXTENSIONS = new Set(['.ps1', '.cmd', '.bat'])
const SCRIPT_TIMEOUT_MS = 10 * 60 * 1000

interface ActiveInstall {
  controller: AbortController
  child?: ChildProcess
  timeout?: NodeJS.Timeout
}

const active = new Map<string, ActiveInstall>()

export function isInstalling(id: string): boolean {
  return active.has(id)
}

export function cancelInstall(id: string): void {
  const entry = active.get(id)
  if (!entry) return

  entry.controller.abort()

  if (entry.timeout) {
    clearTimeout(entry.timeout)
    entry.timeout = undefined
  }

  if (entry.child?.pid) {
    killTree(entry.child.pid)
  }
}

export async function installItem(
  item: CatalogItem,
  emit: (progress: DownloadProgress) => void
): Promise<void> {
  if (active.has(item.id)) {
    throw new Error('Este item já está a ser instalado.')
  }

  const needsChecksum =
    item.install.type === 'archive' || item.install.type === 'script'
  const isExecutableKind = EXECUTABLE_KINDS.has(item.kind)

  if (!item.artifact.sha256 && (needsChecksum || isExecutableKind)) {
    throw new Error(
      'O catálogo não define um checksum SHA-256 para este item. Instalação bloqueada por segurança.'
    )
  }

  const entry: ActiveInstall = { controller: new AbortController() }
  active.set(item.id, entry)

  const dir = join(paths.library, item.id)
  const finalPath = joinInside(dir, item.artifact.fileName)
  const partPath = `${finalPath}.part`
  const hasher = createHash('sha256')

  let total = item.sizeBytes ?? 0
  let received = 0
  let lastEmit = 0
  let lastPercent = -1

  const base = { itemId: item.id, itemName: item.name }

  function send(state: DownloadState, percentOverride?: number, error?: string): void {
    const percent =
      percentOverride ??
      (total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0)

    emit({
      ...base,
      state,
      receivedBytes: received,
      totalBytes: total,
      percent,
      error
    })
  }

  function sendThrottled(): void {
    const now = Date.now()
    const percent = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0
    if (now - lastEmit < 150 && percent === lastPercent) return
    lastEmit = now
    lastPercent = percent
    send('downloading')
  }

  try {
    await mkdir(dir, { recursive: true })
    send('downloading', 0)

    const response = await net.fetch(item.artifact.url, {
      signal: entry.controller.signal,
      redirect: 'follow',
      cache: 'no-store'
    })

    if (!response.ok || !response.body) {
      throw new Error(`O servidor respondeu com HTTP ${response.status}.`)
    }

    const contentLength = Number(response.headers.get('content-length'))
    if (Number.isFinite(contentLength) && contentLength > 0) {
      total = contentLength
    }

    const meter = new Transform({
      transform(chunk: Buffer, _encoding, callback: TransformCallback) {
        received += chunk.length
        hasher.update(chunk)
        sendThrottled()
        callback(null, chunk)
      }
    })

    await pipeline(
      Readable.fromWeb(response.body as never),
      meter,
      createWriteStream(partPath, { flags: 'w' })
    )

    send('verifying', 100)

    const digest = hasher.digest('hex')
    if (
      item.artifact.sha256 &&
      digest.toLowerCase() !== item.artifact.sha256.toLowerCase()
    ) {
      throw new Error(
        'O checksum SHA-256 não corresponde. O ficheiro pode estar corrompido ou ter sido adulterado.'
      )
    }

    await rm(finalPath, { force: true })
    await rename(partPath, finalPath)

    if (item.install.type === 'archive') {
      send('installing', 100)
      await extractArchive(finalPath, dir)
      await rm(finalPath, { force: true })
    } else if (item.install.type === 'script') {
      send('installing', 100)
      await runScript(item, finalPath, dir, entry)
    }

    const executablePath = item.launch
      ? joinInside(dir, item.launch.executable)
      : undefined

    if (executablePath) {
      try {
        await access(executablePath)
      } catch {
        throw new Error(
          `O executável "${item.launch?.executable}" não foi encontrado depois da instalação.`
        )
      }
    }

    await addInstalled({
      id: item.id,
      name: item.name,
      version: item.version,
      kind: item.kind,
      installedAt: new Date().toISOString(),
      dir,
      executablePath,
      launchArgs: item.launch?.args,
      installType: item.install.type
    })

    send('done', 100)
  } catch (error) {
    await rm(partPath, { force: true }).catch(() => undefined)

    if (entry.controller.signal.aborted) {
      send('cancelled')
      throw new Error('Instalação cancelada.')
    }

    const message = error instanceof Error ? error.message : 'Erro desconhecido no download.'
    send('error', undefined, message)
    throw error
  } finally {
    if (entry.timeout) clearTimeout(entry.timeout)
    active.delete(item.id)
  }
}

async function extractArchive(zipPath: string, dir: string): Promise<void> {
  await extract(zipPath, {
    dir,
    onEntry(entry) {
      const mode = (entry.externalFileAttributes >>> 16) & 0xffff
      if ((mode & 0xf000) === 0xa000) {
        throw new Error('O arquivo contém links simbólicos, que não são permitidos.')
      }
    }
  })
}

async function runScript(
  item: CatalogItem,
  scriptPath: string,
  dir: string,
  entry: ActiveInstall
): Promise<void> {
  const extension = extname(scriptPath).toLowerCase()
  if (!SCRIPT_EXTENSIONS.has(extension)) {
    throw new Error('Extensão de script não suportada.')
  }

  const shell: ScriptShell =
    item.install.shell ?? (extension === '.ps1' ? 'powershell' : 'cmd')
  const args = item.install.args ?? []

  const logPath = join(dir, 'install.log')
  const log = createWriteStream(logPath, { flags: 'a' })
  log.write(`\n[${new Date().toISOString()}] ${item.name} ${item.version}\n`)

  const command = shell === 'powershell' ? 'powershell.exe' : 'cmd.exe'
  const commandArgs =
    shell === 'powershell'
      ? [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          scriptPath,
          ...args
        ]
      : ['/d', '/s', '/c', scriptPath, ...args]

  const child = spawn(command, commandArgs, {
    cwd: dir,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  entry.child = child

  let tail = ''
  let timedOut = false

  const collect = (chunk: Buffer | string): void => {
    const text = chunk.toString()
    log.write(text)
    tail = `${tail}${text}`.slice(-4000)
  }

  child.stdout?.on('data', collect)
  child.stderr?.on('data', collect)

  entry.timeout = setTimeout(() => {
    timedOut = true
    if (child.pid) killTree(child.pid)
  }, SCRIPT_TIMEOUT_MS)

  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })

    if (timedOut) {
      throw new Error('O script excedeu o tempo limite de 10 minutos.')
    }

    if (code !== 0) {
      throw new Error(
        `O script terminou com código ${code}.${tail ? `\n${tail}` : ''}`
      )
    }
  } finally {
    if (entry.timeout) {
      clearTimeout(entry.timeout)
      entry.timeout = undefined
    }
    entry.child = undefined
    log.end()
  }
}

function killTree(pid: number): void {
  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore'
    })
    killer.on('error', () => undefined)
    return
  }

  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Processo já terminou.
    }
  }
}
