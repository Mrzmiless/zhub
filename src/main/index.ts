import { join } from 'node:path'
import { app, BrowserWindow, Menu, nativeImage, session, shell, Tray } from 'electron'
import type { AppSection } from '@shared/types'
import icon from '../../resources/icon.png?asset'
import { registerIpcHandlers } from './ipc'
import {
  destroyNotificationCenter,
  initNotificationCenter,
  notify
} from './services/notificationCenter'
import {
  checkUpdatesNow,
  startUpdateWatcher,
  stopUpdateWatcher
} from './services/updateWatcher'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
let pendingSection: AppSection | null = null

// Windows uses this ID to group the app in the taskbar and to attribute
// notifications. It must match the appId used by the installer.
app.setAppUserModelId('com.zhub.app')

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.whenReady().then(() => {
    // No camera, microphone, notifications, etc. without explicit implementation.
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false)
    })

    registerIpcHandlers()
    initNotificationCenter({ onOpenSection: openAppSection })
    createWindow()
    createTray()
    startUpdateWatcher()

    app.on('activate', () => {
      showMainWindow()
    })
  })

  app.on('before-quit', () => {
    isQuitting = true
    stopUpdateWatcher()
    destroyNotificationCenter()
    tray?.destroy()
    tray = null
  })

  app.on('window-all-closed', () => {
    // With a tray the app keeps running in the background; without one it closes as usual.
    if (!isQuitting && !tray) app.quit()
  })
}

function createWindow(): void {
  const isMac = process.platform === 'darwin'

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 940,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#050505',
    title: 'ZHUB',
    icon,
    // Windows/Linux use the title bar drawn by the renderer; on macOS
    // the native traffic lights stay with the bar hidden.
    frame: isMac,
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 16, y: 15 } : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  // Closing the window keeps the app in the system tray.
  mainWindow.on('close', (event) => {
    if (isQuitting) return
    event.preventDefault()
    mainWindow?.hide()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // Keeps the title bar maximize/restore button in sync.
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true)
  })

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false)
  })

  // External links open in the system browser; no arbitrary Electron windows.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  // Stops the renderer from navigating outside the app.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devServerUrl = process.env['ELECTRON_RENDERER_URL']
    if (!devServerUrl || !url.startsWith(devServerUrl)) {
      event.preventDefault()
    }
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow.webContents.on('did-finish-load', () => {
    flushPendingSection()
  })
}

function createTray(): void {
  if (tray) return

  const size = process.platform === 'darwin' ? 18 : 16
  const image = nativeImage
    .createFromPath(icon)
    .resize({ width: size, height: size, quality: 'best' })

  try {
    tray = new Tray(image)
  } catch {
    tray = null
    return
  }

  tray.setToolTip('ZHUB')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open ZHUB', click: () => showMainWindow() },
      {
        label: 'Check for updates',
        click: () => {
          void checkUpdatesNow({ notify: true })
            .then((result) => {
              const hasUpdate =
                result.app.available ||
                (result.catalog.available && !result.catalog.blocked)

              if (!hasUpdate) {
                notify({
                  title: 'ZHUB is up to date',
                  body: 'No app or list updates right now.',
                  tone: 'success',
                  section: 'settings'
                })
              }
            })
            .catch(() => undefined)
        }
      },
      { type: 'separator' },
      { label: 'Quit', click: () => quitApp() }
    ])
  )

  tray.on('click', () => showMainWindow())
  tray.on('double-click', () => showMainWindow())
}

function showMainWindow(): void {
  if (isQuitting) return

  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }

  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

/** Brings ZHUB forward and opens the section tied to a notification. */
function openAppSection(section?: AppSection): void {
  if (section) pendingSection = section

  showMainWindow()
  flushPendingSection()
}

function flushPendingSection(): void {
  if (!pendingSection) return
  if (!mainWindow || mainWindow.isDestroyed()) return

  if (mainWindow.webContents.isLoading()) {
    mainWindow.webContents.once('did-finish-load', flushPendingSection)
    return
  }

  mainWindow.webContents.send('navigation:open', pendingSection)
  pendingSection = null
}

function quitApp(): void {
  isQuitting = true
  app.quit()
}
