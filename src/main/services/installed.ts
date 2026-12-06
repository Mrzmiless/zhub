import { rm } from 'node:fs/promises'
import { basename, join, resolve, sep } from 'node:path'
import type { InstalledItem } from '@shared/types'
import { paths, readJson, writeJson } from './paths'

export async function listInstalled(): Promise<InstalledItem[]> {
  const raw = await readJson<unknown>(paths.installed, [])
  if (!Array.isArray(raw)) return []

  return raw
    .filter(
      (entry): entry is InstalledItem =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as InstalledItem).id === 'string' &&
        typeof (entry as InstalledItem).name === 'string' &&
        typeof (entry as InstalledItem).dir === 'string' &&
        isInsideLibrary((entry as InstalledItem).dir)
    )
    .map((entry) => ({
      ...entry,
      launchArgs: Array.isArray(entry.launchArgs)
        ? entry.launchArgs.filter((arg): arg is string => typeof arg === 'string').slice(0, 20)
        : undefined
    }))
}

export async function addInstalled(item: InstalledItem): Promise<void> {
  const installed = await listInstalled()
  const next = installed.filter((entry) => entry.id !== item.id)
  next.push(item)
  await writeJson(paths.installed, next)
}

export async function uninstallItem(id: string): Promise<void> {
  const installed = await listInstalled()
  const entry = installed.find((item) => item.id === id)
  if (!entry) throw new Error('Item não está instalado.')

  const dir = resolve(entry.dir)
  if (!isInsideLibrary(dir)) throw new Error('Diretório de instalação inválido.')

  await rm(dir, { recursive: true, force: true })
  await writeJson(
    paths.installed,
    installed.filter((item) => item.id !== id)
  )
}

export function findInstalled(
  installed: InstalledItem[],
  id: string
): InstalledItem | undefined {
  return installed.find((item) => item.id === id)
}

/**
 * Garante que um caminho fica dentro da biblioteca gerida pela app.
 * Impede que um installed.json adulterado aponte para fora da pasta.
 */
export function isInsideLibrary(candidate: string): boolean {
  const root = resolve(paths.library) + sep
  const target = resolve(candidate)
  return target === resolve(paths.library) || target.startsWith(root)
}

/**
 * Valida o executável guardado no installed.json antes de o abrir.
 */
export function isSafeExecutable(dir: string, executablePath?: string): boolean {
  if (!executablePath) return false
  const resolved = resolve(executablePath)
  if (!isInsideLibrary(resolved)) return false
  const dirRoot = resolve(dir)
  if (resolved === dirRoot || !resolved.startsWith(dirRoot + sep)) return false
  return basename(resolved) !== '' && !resolved.includes('\0')
}

export function joinInside(dir: string, fileName: string): string {
  const target = resolve(join(dir, fileName))
  const root = resolve(dir) + sep
  if (!target.startsWith(root)) throw new Error('Caminho de ficheiro inválido.')
  return target
}
