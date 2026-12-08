import { contextBridge, ipcRenderer } from 'electron'
import type { NotificationApi, NotificationItem } from '@shared/types'

const api: NotificationApi = {
  onState: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, items: NotificationItem[]): void => {
      callback(items)
    }

    ipcRenderer.on('notification:state', listener)

    return () => {
      ipcRenderer.removeListener('notification:state', listener)
    }
  },
  onSound: (callback) => {
    const listener = (): void => callback()

    ipcRenderer.on('notification:sound', listener)

    return () => {
      ipcRenderer.removeListener('notification:sound', listener)
    }
  },
  ready: () => ipcRenderer.send('notification:ready'),
  dismiss: (id) => ipcRenderer.send('notification:dismiss', id),
  click: (id) => ipcRenderer.send('notification:click', id),
  setHover: (id, hovering) => ipcRenderer.send('notification:hover', id, hovering),
  reportHeight: (height) => ipcRenderer.send('notification:height', height),
  exitFinished: (id) => ipcRenderer.send('notification:exit-finished', id)
}

contextBridge.exposeInMainWorld('notificationApi', api)
