import { createHash, scryptSync, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { app, clipboard, dialog } from 'electron'
import type {
  AdminFileHash,
  AdminValidationResult,
  CatalogDocument
} from '@shared/types'
import { validateCatalog } from './catalog'
import { readJson, paths } from './paths'

/** Same parameters used by `app.py --set-admin-password`. */
const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const MAX_CATALOG_BYTES = 2_000_000

interface AdminSecret {
  salt: string
  hash: string
}

export async function isAdminConfigured(): Promise<boolean> {
  return (await readSecret()) !== null
}

/**
 * Compares the password with the scrypt hash stored in
 * `%APPDATA%/zhub/admin-key.json`. The file is created outside the app by
 * `app.py --set-admin-password`, so it never goes into the repository.
 */
export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) {
    return false
  }

  const secret = await readSecret()
  if (!secret) {
    await delay(250)
    return false
  }

  const expected = Buffer.from(secret.hash, 'hex')
  const derived = scryptSync(password, Buffer.from(secret.salt, 'hex'), expected.length, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P
  })

  const valid =
    expected.length === derived.length && timingSafeEqual(expected, derived)

  if (!valid) await delay(400)
  return valid
}

export function validateCatalogForAdmin(raw: unknown): AdminValidationResult {
  const { catalog, errors } = validateCatalog(raw)

  return {
    ok: errors.length === 0 && catalog !== null,
    errors,
    catalog: catalog ? toDocument(catalog) : undefined
  }
}

/** Opens the file picker and calculates the SHA-256 of the chosen file. */
export async function hashLocalFile(): Promise<AdminFileHash | null> {
  const result = await dialog.showOpenDialog({
    title: 'Choose a file to hash with SHA-256',
    properties: ['openFile']
  })

  const filePath = result.filePaths[0]
  if (result.canceled || !filePath) return null

  const hasher = createHash('sha256')
  let sizeBytes = 0

  for await (const chunk of createReadStream(filePath)) {
    const buffer = chunk as Buffer
    hasher.update(buffer)
    sizeBytes += buffer.length
  }

  return {
    fileName: basename(filePath),
    sizeBytes,
    sha256: hasher.digest('hex')
  }
}

/**
 * Validates the JSON and opens the "Save as" dialog. It doesn't write to any
 * fixed path: the user chooses where to save the generated catalog.
 */
export async function saveCatalogFile(content: string): Promise<string | null> {
  if (content.length > MAX_CATALOG_BYTES) {
    throw new Error('The catalog is too big.')
  }

  let raw: unknown
  try {
    raw = JSON.parse(content)
  } catch {
    throw new Error("The catalog isn't valid JSON.")
  }

  const { catalog, errors } = validateCatalog(raw)
  if (!catalog || errors.length > 0) {
    throw new Error(errors.length > 0 ? errors.join('\n') : 'Invalid catalog.')
  }

  const schemaVersion =
    isRecord(raw) && typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 2

  const document = {
    schemaVersion,
    version: catalog.version,
    updatedAt: catalog.updatedAt ?? new Date().toISOString(),
    notes: catalog.notes,
    minAppVersion: catalog.minAppVersion,
    items: catalog.items
  }

  const result = await dialog.showSaveDialog({
    title: 'Save catalog',
    defaultPath: join(app.getPath('documents'), 'catalog.json'),
    filters: [{ name: 'Catalog JSON', extensions: ['json'] }]
  })

  if (result.canceled || !result.filePath) return null

  await writeFile(result.filePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8')
  return result.filePath
}

export function copyCatalogToClipboard(content: string): void {
  if (content.length > MAX_CATALOG_BYTES) {
    throw new Error('The catalog is too big.')
  }

  clipboard.writeText(content)
}

function toDocument(catalog: {
  version: string
  updatedAt?: string
  notes?: string
  minAppVersion?: string
  items: CatalogDocument['items']
}): CatalogDocument {
  return {
    version: catalog.version,
    updatedAt: catalog.updatedAt,
    notes: catalog.notes,
    minAppVersion: catalog.minAppVersion,
    items: catalog.items
  }
}

async function readSecret(): Promise<AdminSecret | null> {
  const raw = await readJson<unknown>(paths.adminKey, null)
  if (!isRecord(raw)) return null

  const { salt, hash } = raw
  if (typeof salt !== 'string' || !/^[a-f0-9]{32}$/i.test(salt)) return null
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) return null

  return { salt, hash }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
