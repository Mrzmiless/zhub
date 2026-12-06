export type ItemKind = 'app' | 'game' | 'tool' | 'pack'

export interface Artifact {
  /** URL https de onde o ficheiro é descarregado. */
  url: string
  /** Nome do ficheiro final (sem diretórios). */
  fileName: string
  /** SHA-256 esperado. Obrigatório para archives e scripts. */
  sha256?: string
}

export type InstallType = 'download' | 'archive' | 'script'
export type ScriptShell = 'powershell' | 'cmd'

export interface InstallSpec {
  type: InstallType
  /** Só para scripts: powershell ou cmd. */
  shell?: ScriptShell
  /** Argumentos passados ao script. Nunca uma string de shell. */
  args?: string[]
}

export interface LaunchSpec {
  /** Executável relativo à pasta do item. */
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
  /** Versão da lista (independente da versão da app). */
  version: string
  updatedAt?: string
  notes?: string
  /** Versão mínima da app exigida por esta lista. */
  minAppVersion?: string
  source: 'bundled' | 'user'
  items: CatalogItem[]
}

export interface Preferences {
  /** Tags desativadas pelo utilizador; itens com estas tags ficam escondidos. */
  disabledTags: string[]
  checkUpdatesOnStartup: boolean
  autoApplyCatalogUpdates: boolean
  /** Scripts de instalação exigem opt-in explícito. */
  allowScripts: boolean
}

export type DownloadState =
  | 'queued'
  | 'downloading'
  | 'verifying'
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
  /** A lista exige uma versão da app superior à atual. */
  blocked?: boolean
  error?: string
}

export interface UpdateCheckResult {
  checkedAt: string
  app: AppUpdateInfo
  catalog: CatalogUpdateInfo
}

export interface UpdateProgress {
  percent: number
  transferred: number
  total: number
  bytesPerSecond: number
}

export interface ZhubApi {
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
  onDownloadProgress(callback: (progress: DownloadProgress) => void): () => void
  onUpdateProgress(callback: (progress: UpdateProgress) => void): () => void
}
