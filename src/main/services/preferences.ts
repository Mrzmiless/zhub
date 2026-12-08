import type { Preferences } from '@shared/types'
import { paths, readJson, writeJson } from './paths'

export const DEFAULT_PREFERENCES: Preferences = {
  disabledTags: [],
  checkUpdatesOnStartup: true,
  autoApplyCatalogUpdates: false,
  allowScripts: false,
  useLegacyNotifications: false,
  notificationSound: true
}

const TAG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/
const MAX_TAGS = 32

export async function getPreferences(): Promise<Preferences> {
  const stored = await readJson<Partial<Preferences>>(paths.preferences, {})
  return normalizePreferences({ ...DEFAULT_PREFERENCES, ...stored })
}

export async function savePreferences(input: Preferences): Promise<Preferences> {
  const preferences = normalizePreferences(input)
  await writeJson(paths.preferences, preferences)
  return preferences
}

function normalizePreferences(input: Partial<Preferences>): Preferences {
  const disabledTags = [
    ...new Set(
      (Array.isArray(input.disabledTags) ? input.disabledTags : [])
        .map((tag) => String(tag).trim().toLowerCase())
        .filter((tag) => TAG_PATTERN.test(tag))
    )
  ].slice(0, MAX_TAGS)

  return {
    disabledTags,
    checkUpdatesOnStartup: input.checkUpdatesOnStartup !== false,
    autoApplyCatalogUpdates: input.autoApplyCatalogUpdates === true,
    allowScripts: input.allowScripts === true,
    useLegacyNotifications: input.useLegacyNotifications === true,
    notificationSound: input.notificationSound !== false
  }
}
