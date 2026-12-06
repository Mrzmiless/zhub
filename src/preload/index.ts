import { contextBridge, ipcRenderer } from 'electron'
import type { DownloadProgress, UpdateProgress, ZhubApi } from '@shared/types'

const api: ZhubApi = {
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
  onDownloadProgress: (callback) => subscribe<DownloadProgress>('download:progress', callback),
  onUpdateProgress: (callback) => subscribe<UpdateProgress>('update:progress', callback)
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
