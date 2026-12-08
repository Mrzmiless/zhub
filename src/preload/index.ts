import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSection,
  DownloadProgress,
  UpdateCheckEvent,
  UpdateProgress,
  ZhubApi
} from '@shared/types'

const api: ZhubApi = {
  platform: process.platform,
  appVersion: String(ipcRenderer.sendSync('app:version') ?? ''),
  getPreferences: () => ipcRenderer.invoke('preferences:get'),
  savePreferences: (preferences) => ipcRenderer.invoke('preferences:save', preferences),
  getCatalog: () => ipcRenderer.invoke('catalog:get'),
  refreshCatalog: () => ipcRenderer.invoke('catalog:refresh'),
  listInstalled: () => ipcRenderer.invoke('installed:list'),
  install: (id) => ipcRenderer.invoke('install:start', id),
  cancelInstall: (id) => ipcRenderer.invoke('install:cancel', id),
  launch: (id) => ipcRenderer.invoke('installed:launch', id),
  reveal: (id) => ipcRenderer.invoke('installed:reveal', id),
  uninstall: (id) => ipcRenderer.invoke('installed:uninstall', id),
  openLibrary: () => ipcRenderer.invoke('library:open'),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  checkUpdates: () => ipcRenderer.invoke('updates:check'),
  downloadAppUpdate: () => ipcRenderer.invoke('updates:download-app'),
  quitAndInstall: () => ipcRenderer.invoke('updates:quit-and-install'),
  applyCatalogUpdate: () => ipcRenderer.invoke('updates:apply-catalog'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  isWindowMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  adminIsConfigured: () => ipcRenderer.invoke('admin:is-configured'),
  adminUnlock: (password) => ipcRenderer.invoke('admin:unlock', password),
  adminValidateCatalog: (raw) => ipcRenderer.invoke('admin:validate-catalog', raw),
  adminSaveCatalog: (content) => ipcRenderer.invoke('admin:save-catalog', content),
  adminCopyCatalog: (content) => ipcRenderer.invoke('admin:copy-catalog', content),
  showNotification: (input) => ipcRenderer.invoke('notifications:show', input),
  testNotification: (tone) => ipcRenderer.invoke('notifications:test', tone),
  onWindowMaximizedChange: (callback) =>
    subscribe<boolean>('window:maximized-changed', callback),
  onUpdatesChecked: (callback) =>
    subscribe<UpdateCheckEvent>('updates:checked', callback),
  onDownloadProgress: (callback) => subscribe<DownloadProgress>('download:progress', callback),
  onUpdateProgress: (callback) => subscribe<UpdateProgress>('update:progress', callback),
  onNavigate: (callback) => subscribe<AppSection>('navigation:open', callback)
}

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => {
    callback(payload)
  }

  ipcRenderer.on(channel, listener)

  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

contextBridge.exposeInMainWorld('zhub', api)
