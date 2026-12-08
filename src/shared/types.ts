export type ItemKind = 'app' | 'game' | 'tool' | 'pack'

export interface Artifact {
  /** HTTPS URL the file is downloaded from. */
  url: string
  /** Final file name (no directories). */
  fileName: string
}

export type InstallType = 'download' | 'archive' | 'script'
export type ScriptShell = 'powershell' | 'cmd'

export interface InstallSpec {
  type: InstallType
  /** Scripts only: powershell or cmd. */
  shell?: ScriptShell
  /** Args passed to the script. Never a shell string. */
  args?: string[]
}

export interface LaunchSpec {
  /** Executable relative to the item folder. */
  executable: string
  args?: string[]
}

export interface CatalogItem {
  id: string
  name: string
  description: string
  version: string
  kind: ItemKind
  author?: string
  tags: string[]
  sizeBytes?: number
  artifact: Artifact
  install: InstallSpec
  launch?: LaunchSpec
}

export interface CatalogSnapshot {
  /** List version (independent of the app version). */
  version: string
  updatedAt?: string
  notes?: string
  /** Minimum app version required by this list. */
  minAppVersion?: string
  source: 'bundled' | 'user'
  items: CatalogItem[]
}

export interface Preferences {
  /** Tags disabled by the user; items with these tags stay hidden. */
  disabledTags: string[]
  checkUpdatesOnStartup: boolean
  autoApplyCatalogUpdates: boolean
  /** Install scripts need explicit opt-in. */
  allowScripts: boolean
  /** Use the system notifications instead of the custom ZHUB popups. */
  useLegacyNotifications: boolean
  /** Play resources/notification.mp3 when a notification is shown. */
  notificationSound: boolean
}

export type DownloadState =
  | 'queued'
  | 'downloading'
  | 'installing'
  | 'done'
  | 'error'
  | 'cancelled'

export interface DownloadProgress {
  itemId: string
  itemName: string
  state: DownloadState
  receivedBytes: number
  totalBytes: number
  percent: number
  error?: string
}

export interface InstalledItem {
  id: string
  name: string
  version: string
  kind: ItemKind
  installedAt: string
  dir: string
  executablePath?: string
  launchArgs?: string[]
  installType?: InstallType
}

export interface AppInfo {
  appVersion: string
  electronVersion: string
  platform: string
  catalogVersion: string
  catalogSource: 'bundled' | 'user'
}

export interface AppUpdateInfo {
  available: boolean
  version?: string
  releaseNotes?: string
  releaseDate?: string
  error?: string
}

export interface CatalogUpdateInfo {
  available: boolean
  version?: string
  notes?: string
  itemCount?: number
  minAppVersion?: string
  /** The list needs a newer app version than the current one. */
  blocked?: boolean
  error?: string
}

export interface UpdateCheckResult {
  checkedAt: string
  app: AppUpdateInfo
  catalog: CatalogUpdateInfo
}

export interface UpdateCheckEvent {
  result: UpdateCheckResult
  /** True when there's a version that hasn't been announced yet. */
  hasNew: boolean
}

export interface UpdateProgress {
  percent: number
  transferred: number
  total: number
  bytesPerSecond: number
}

/** App sections a notification can open. */
export type AppSection = 'catalog' | 'downloads' | 'installed' | 'settings' | 'admin'

export type NotificationTone = 'info' | 'success' | 'error'

export interface NotificationInput {
  /** Short heading. Defaults to "ZHUB". */
  title?: string
  body: string
  tone?: NotificationTone
  /** Section opened when the notification is clicked. */
  section?: AppSection
}

export interface NotificationItem {
  /** UUID created with crypto.randomUUID(). */
  id: string
  title: string
  body: string
  tone: NotificationTone
  section?: AppSection
  /** The card is sliding out and will be removed right after. */
  exiting: boolean
}

/** Bridge exposed only to the notification window renderer. */
export interface NotificationApi {
  onState(callback: (items: NotificationItem[]) => void): () => void
  onSound(callback: () => void): () => void
  ready(): void
  dismiss(id: string): void
  click(id: string): void
  setHover(id: string, hovering: boolean): void
  reportHeight(height: number): void
  exitFinished(id: string): void
}

/** Catalog without source metadata, used by the admin builder. */
export interface CatalogDocument {
  version: string
  updatedAt?: string
  notes?: string
  minAppVersion?: string
  items: CatalogItem[]
}

export interface AdminValidationResult {
  ok: boolean
  errors: string[]
  catalog?: CatalogDocument
}

export interface ZhubApi {
  /** Main process platform (win32, darwin, linux…). */
  platform: string
  /** Runtime app version, read from the main process at startup. */
  appVersion: string
  getPreferences(): Promise<Preferences>
  savePreferences(preferences: Preferences): Promise<Preferences>
  getCatalog(): Promise<CatalogSnapshot>
  refreshCatalog(): Promise<CatalogSnapshot>
  listInstalled(): Promise<InstalledItem[]>
  install(id: string): Promise<void>
  cancelInstall(id: string): Promise<void>
  launch(id: string): Promise<void>
  reveal(id: string): Promise<void>
  uninstall(id: string): Promise<void>
  openLibrary(): Promise<void>
  getAppInfo(): Promise<AppInfo>
  checkUpdates(): Promise<UpdateCheckResult>
  downloadAppUpdate(): Promise<void>
  quitAndInstall(): Promise<void>
  applyCatalogUpdate(): Promise<CatalogSnapshot>
  minimizeWindow(): Promise<void>
  toggleMaximizeWindow(): Promise<void>
  closeWindow(): Promise<void>
  isWindowMaximized(): Promise<boolean>
  adminIsConfigured(): Promise<boolean>
  adminUnlock(password: string): Promise<boolean>
  adminValidateCatalog(raw: unknown): Promise<AdminValidationResult>
  adminSaveCatalog(content: string): Promise<string | null>
  adminCopyCatalog(content: string): Promise<void>
  showNotification(input: NotificationInput): Promise<void>
  testNotification(tone: NotificationTone): Promise<void>
  onWindowMaximizedChange(callback: (maximized: boolean) => void): () => void
  onUpdatesChecked(callback: (event: UpdateCheckEvent) => void): () => void
  onDownloadProgress(callback: (progress: DownloadProgress) => void): () => void
  onUpdateProgress(callback: (progress: UpdateProgress) => void): () => void
  onNavigate(callback: (section: AppSection) => void): () => void
}
