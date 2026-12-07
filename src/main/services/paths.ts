import { app } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(value, null, 2), 'utf8')
}

export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  await writeFile(temporary, JSON.stringify(value, null, 2), 'utf8')
  await rename(temporary, file)
}

export const paths = {
  get userData(): string {
    return app.getPath('userData')
  },
  get library(): string {
    return join(app.getPath('userData'), 'library')
  },
  get preferences(): string {
    return join(app.getPath('userData'), 'preferences.json')
  },
  get installed(): string {
    return join(app.getPath('userData'), 'installed.json')
  },
  get userCatalog(): string {
    return join(app.getPath('userData'), 'catalog.json')
  },
  get catalogBackup(): string {
    return join(app.getPath('userData'), 'catalog.backup.json')
  },
  get adminKey(): string {
    return join(app.getPath('userData'), 'admin-key.json')
  },
  get bundledCatalog(): string {
    return app.isPackaged
      ? join(process.resourcesPath, 'catalog.json')
      : join(app.getAppPath(), 'resources', 'catalog.json')
  },
  get appConfig(): string {
    return app.isPackaged
      ? join(process.resourcesPath, 'app-config.json')
      : join(app.getAppPath(), 'resources', 'app-config.json')
  }
}
