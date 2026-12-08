import { join } from 'node:path'
import {
  BrowserWindow,
  ipcMain,
  nativeImage,
  Notification,
  screen,
  type IpcMainEvent
} from 'electron'
import iconPath from '../../../resources/icon.png?asset'
import type {
  AppSection,
  NotificationInput,
  NotificationItem,
  NotificationTone
} from '@shared/types'
import { getPreferences } from './preferences'

const MAX_VISIBLE = 3
const DISPLAY_MS = 5000
const EXIT_MS = 300
const EXIT_FALLBACK_MS = 900
const WINDOW_WIDTH = 340

const appIcon = nativeImage.createFromPath(iconPath)

interface PendingNotification {
  title: string
  body: string
  tone: NotificationTone
  section?: AppSection
  /** Play resources/notification.mp3 when the card is actually shown. */
  sound: boolean
}

interface VisibleEntry {
  item: NotificationItem
  timer: NodeJS.Timeout | null
  exitTimer: NodeJS.Timeout | null
  remaining: number
  startedAt: number
}

let notificationWindow: BrowserWindow | null = null
let windowReady = false
let measuredHeight = 0
let pendingSound = false
let openSectionHandler: ((section?: AppSection) => void) | null = null
let listening = false

const visible: VisibleEntry[] = []
const queued: PendingNotification[] = []
const legacyNotifications = new Set<Notification>()

/**
 * Wires the notification window and the section callback. Safe to call more
 * than once; the listeners are only registered the first time.
 */
export function initNotificationCenter(options: {
  onOpenSection: (section?: AppSection) => void
}): void {
  openSectionHandler = options.onOpenSection

  if (listening) return
  listening = true

  ipcMain.on('notification:ready', (event) => {
    if (!isNotificationWindow(event)) return
    renderState()

    if (pendingSound) {
      pendingSound = false
      sendSound()
    }

    maybeShow()
  })

  ipcMain.on('notification:dismiss', (event, id: unknown) => {
    if (!isNotificationWindow(event) || typeof id !== 'string') return
    dismissNotification(id)
  })

  ipcMain.on('notification:click', (event, id: unknown) => {
    if (!isNotificationWindow(event) || typeof id !== 'string') return
    openNotification(id)
  })

  ipcMain.on('notification:hover', (event, id: unknown, hovering: unknown) => {
    if (!isNotificationWindow(event)) return
    if (typeof id !== 'string' || typeof hovering !== 'boolean') return
    setNotificationHover(id, hovering)
  })

  ipcMain.on('notification:height', (event, height: unknown) => {
    if (!isNotificationWindow(event) || typeof height !== 'number') return
    updateHeight(height)
  })

  ipcMain.on('notification:exit-finished', (event, id: unknown) => {
    if (!isNotificationWindow(event) || typeof id !== 'string') return
    finishExit(id)
  })
}

/** Sends a notification through the custom popup or the native system one. */
export function notify(input: NotificationInput): void {
  void getPreferences()
    .then((preferences) => {
      const payload = normalize(input, preferences.notificationSound)

      if (preferences.useLegacyNotifications) showLegacy(payload)
      else showCustom(payload)
    })
    .catch(() => showCustom(normalize(input, true)))
}

/** Closes every custom popup, used when switching to legacy notifications. */
export function dismissAllNotifications(): void {
  for (const entry of visible) {
    clearTimer(entry)
    if (entry.exitTimer) clearTimeout(entry.exitTimer)
  }

  visible.length = 0
  queued.length = 0
  pendingSound = false
  measuredHeight = 0
  renderState()
  notificationWindow?.hide()
}

export function destroyNotificationCenter(): void {
  dismissAllNotifications()

  for (const notification of legacyNotifications) {
    notification.close()
  }
  legacyNotifications.clear()

  if (notificationWindow && !notificationWindow.isDestroyed()) {
    notificationWindow.destroy()
  }
  notificationWindow = null
  windowReady = false
  measuredHeight = 0
  pendingSound = false
}

function normalize(input: NotificationInput, sound: boolean): PendingNotification {
  const rawTitle = typeof input.title === 'string' ? input.title.trim() : ''
  const rawBody = typeof input.body === 'string' ? input.body.trim() : ''
  const tone: NotificationTone =
    input.tone === 'success' || input.tone === 'error' ? input.tone : 'info'

  return {
    title: (rawTitle || 'ZHUB').slice(0, 80),
    body: rawBody.slice(0, 240),
    tone,
    section: isSection(input.section) ? input.section : undefined,
    sound
  }
}

function isSection(value: unknown): value is AppSection {
  return (
    value === 'catalog' ||
    value === 'downloads' ||
    value === 'installed' ||
    value === 'settings' ||
    value === 'admin'
  )
}

function showCustom(payload: PendingNotification): void {
  ensureWindow()

  if (visible.length >= MAX_VISIBLE) {
    if (queued.length < 32) queued.push(payload)
    return
  }

  pushVisible(payload)
}

function pushVisible(payload: PendingNotification): void {
  const entry: VisibleEntry = {
    item: {
      id: crypto.randomUUID(),
      title: payload.title,
      body: payload.body,
      tone: payload.tone,
      section: payload.section,
      exiting: false
    },
    timer: null,
    exitTimer: null,
    remaining: DISPLAY_MS,
    startedAt: 0
  }

  visible.push(entry)
  startTimer(entry)
  if (payload.sound) requestSound()
  renderState()
  maybeShow()
}

function fillFromQueue(): void {
  while (visible.length < MAX_VISIBLE && queued.length > 0) {
    const next = queued.shift()
    if (!next) break

    const entry: VisibleEntry = {
      item: {
        id: crypto.randomUUID(),
        title: next.title,
        body: next.body,
        tone: next.tone,
        section: next.section,
        exiting: false
      },
      timer: null,
      exitTimer: null,
      remaining: DISPLAY_MS,
      startedAt: 0
    }

    visible.push(entry)
    startTimer(entry)
    if (next.sound) requestSound()
  }
}

function ensureWindow(): void {
  if (notificationWindow && !notificationWindow.isDestroyed()) return

  windowReady = false
  measuredHeight = 0

  const window = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: 120,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/notification.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required'
    }
  })

  notificationWindow = window
  window.setMenuBarVisibility(false)
  window.setAlwaysOnTop(true, 'floating')

  window.on('closed', () => {
    if (notificationWindow !== window) return

    for (const entry of visible) {
      clearTimer(entry)
      if (entry.exitTimer) clearTimeout(entry.exitTimer)
    }

    visible.length = 0
    queued.length = 0
    notificationWindow = null
    windowReady = false
    measuredHeight = 0
    pendingSound = false
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  window.webContents.on('did-finish-load', () => {
    windowReady = true
    renderState()
    maybeShow()
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  if (devServerUrl) {
    void window.loadURL(`${devServerUrl}/notification.html`)
  } else {
    void window.loadFile(join(__dirname, '../renderer/notification.html'))
  }
}

function renderState(): void {
  const window = notificationWindow
  if (!window || window.isDestroyed() || !windowReady) return

  window.webContents.send(
    'notification:state',
    visible.map((entry) => entry.item)
  )
}

function requestSound(): void {
  if (!windowReady) {
    pendingSound = true
    return
  }

  sendSound()
}

function sendSound(): void {
  const window = notificationWindow
  if (!window || window.isDestroyed() || !windowReady) {
    pendingSound = true
    return
  }

  window.webContents.send('notification:sound')
}

function updateHeight(value: number): void {
  if (!Number.isFinite(value)) return

  const next = value <= 0 ? 0 : Math.round(Math.min(1200, Math.max(1, value)))
  if (next !== measuredHeight) measuredHeight = next
  maybeShow()
}

function maybeShow(): void {
  const window = notificationWindow
  if (!window || window.isDestroyed() || !windowReady) return

  if (visible.length === 0) {
    if (window.isVisible()) window.hide()
    measuredHeight = 0
    return
  }

  // The renderer measures its content and reports the height. Showing before
  // that would flash a wrongly sized window, so wait for the first report.
  if (measuredHeight <= 0) return

  positionWindow()

  if (!window.isVisible()) window.showInactive()
}

function positionWindow(): void {
  const window = notificationWindow
  if (!window || window.isDestroyed()) return

  const { workArea } = screen.getPrimaryDisplay()
  const width = Math.min(WINDOW_WIDTH, workArea.width)
  const height = Math.max(1, measuredHeight)

  // Flush with the screen edge and the top of the taskbar: no margins at all.
  window.setBounds({
    x: Math.round(workArea.x + workArea.width - width),
    y: Math.round(workArea.y + workArea.height - height),
    width,
    height
  })
}

function startTimer(entry: VisibleEntry): void {
  entry.startedAt = Date.now()
  entry.timer = setTimeout(() => {
    entry.timer = null
    dismissNotification(entry.item.id)
  }, Math.max(0, entry.remaining))
}

function clearTimer(entry: VisibleEntry): void {
  if (!entry.timer) return
  clearTimeout(entry.timer)
  entry.timer = null
}

function pauseTimer(entry: VisibleEntry): void {
  if (!entry.timer) return
  clearTimeout(entry.timer)
  entry.timer = null
  entry.remaining = Math.max(0, entry.remaining - (Date.now() - entry.startedAt))
}

function resumeTimer(entry: VisibleEntry): void {
  if (entry.timer || entry.item.exiting) return

  if (entry.remaining <= 0) {
    dismissNotification(entry.item.id)
    return
  }

  startTimer(entry)
}

function setNotificationHover(id: string, hovering: boolean): void {
  const entry = visible.find((candidate) => candidate.item.id === id)
  if (!entry || entry.item.exiting) return

  if (hovering) pauseTimer(entry)
  else resumeTimer(entry)
}

function dismissNotification(id: string): void {
  const entry = visible.find((candidate) => candidate.item.id === id)
  if (!entry || entry.item.exiting) return

  clearTimer(entry)
  entry.item = { ...entry.item, exiting: true }
  renderState()

  // The renderer reports when the slide-down animation ends. The timeout is
  // only a safety net in case the window is hidden or animations are disabled.
  entry.exitTimer = setTimeout(() => finishExit(id), EXIT_MS + EXIT_FALLBACK_MS)
}

function finishExit(id: string): void {
  const index = visible.findIndex((candidate) => candidate.item.id === id)
  if (index === -1) return

  const entry = visible[index]
  if (!entry.item.exiting) return

  if (entry.exitTimer) {
    clearTimeout(entry.exitTimer)
    entry.exitTimer = null
  }

  visible.splice(index, 1)
  fillFromQueue()
  renderState()
  maybeShow()
}

function openNotification(id: string): void {
  const entry = visible.find((candidate) => candidate.item.id === id)
  if (!entry || entry.item.exiting) return

  openSectionHandler?.(entry.item.section)
  dismissNotification(id)
}

function showLegacy(payload: PendingNotification): void {
  if (!Notification.isSupported()) {
    showCustom(payload)
    return
  }

  const notification = new Notification({
    title: payload.title,
    body: payload.body,
    icon: appIcon.isEmpty() ? undefined : appIcon,
    silent: true
  })

  legacyNotifications.add(notification)

  const cleanup = (): void => {
    legacyNotifications.delete(notification)
  }

  notification.on('click', () => {
    openSectionHandler?.(payload.section)
    cleanup()
  })
  notification.on('close', cleanup)
  notification.on('failed', cleanup)

  notification.show()

  if (payload.sound) {
    // The native notification stays silent; play the same resource sound used
    // by the custom popups instead.
    ensureWindow()
    requestSound()
  }
}

function isNotificationWindow(event: IpcMainEvent): boolean {
  return Boolean(
    notificationWindow &&
      !notificationWindow.isDestroyed() &&
      event.sender === notificationWindow.webContents
  )
}
