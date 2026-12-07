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
const WINDOW_WIDTH = 380
const SCREEN_MARGIN = 16

const appIcon = nativeImage.createFromPath(iconPath)

interface PendingNotification {
  title: string
  body: string
  tone: NotificationTone
  section?: AppSection
}

interface VisibleEntry {
  item: NotificationItem
  timer: NodeJS.Timeout | null
  remaining: number
  startedAt: number
}

let notificationWindow: BrowserWindow | null = null
let windowReady = false
let measuredHeight = 0
let nextId = 1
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

  ipcMain.on('notification:dismiss', (event, id: unknown) => {
    if (!isNotificationWindow(event) || typeof id !== 'number') return
    dismissNotification(id)
  })

  ipcMain.on('notification:click', (event, id: unknown) => {
    if (!isNotificationWindow(event) || typeof id !== 'number') return
    openNotification(id)
  })

  ipcMain.on('notification:hover', (event, id: unknown, hovering: unknown) => {
    if (!isNotificationWindow(event)) return
    if (typeof id !== 'number' || typeof hovering !== 'boolean') return
    setNotificationHover(id, hovering)
  })

  ipcMain.on('notification:height', (event, height: unknown) => {
    if (!isNotificationWindow(event) || typeof height !== 'number') return
    updateHeight(height)
  })
}

/** Sends a notification through the custom popup or the native system one. */
export function notify(input: NotificationInput): void {
  const payload = normalize(input)
  if (!payload.body) return

  void getPreferences()
    .then((preferences) => {
      if (preferences.useLegacyNotifications) showLegacy(payload)
      else showCustom(payload)
    })
    .catch(() => showCustom(payload))
}

/** Closes every custom popup, used when switching to legacy notifications. */
export function dismissAllNotifications(): void {
  for (const entry of visible) clearTimer(entry)
  visible.length = 0
  queued.length = 0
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
}

function normalize(input: NotificationInput): PendingNotification {
  const rawTitle = typeof input.title === 'string' ? input.title.trim() : ''
  const rawBody = typeof input.body === 'string' ? input.body.trim() : ''
  const tone: NotificationTone =
    input.tone === 'success' || input.tone === 'error' ? input.tone : 'info'

  return {
    title: (rawTitle || 'ZHUB').slice(0, 80),
    body: rawBody.slice(0, 240),
    tone,
    section: isSection(input.section) ? input.section : undefined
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
      id: nextId++,
      title: payload.title,
      body: payload.body,
      tone: payload.tone,
      section: payload.section,
      exiting: false
    },
    timer: null,
    remaining: DISPLAY_MS,
    startedAt: 0
  }

  visible.push(entry)
  startTimer(entry)
  renderState()
  maybeShow()
}

function fillFromQueue(): void {
  while (visible.length < MAX_VISIBLE && queued.length > 0) {
    const next = queued.shift()
    if (!next) break

    const entry: VisibleEntry = {
      item: {
        id: nextId++,
        title: next.title,
        body: next.body,
        tone: next.tone,
        section: next.section,
        exiting: false
      },
      timer: null,
      remaining: DISPLAY_MS,
      startedAt: 0
    }

    visible.push(entry)
    startTimer(entry)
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
      backgroundThrottling: false
    }
  })

  notificationWindow = window
  window.setMenuBarVisibility(false)
  window.setAlwaysOnTop(true, 'floating')

  window.on('closed', () => {
    if (notificationWindow !== window) return

    for (const entry of visible) clearTimer(entry)
    visible.length = 0
    queued.length = 0
    notificationWindow = null
    windowReady = false
    measuredHeight = 0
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

function updateHeight(value: number): void {
  if (!Number.isFinite(value)) return

  const next = Math.round(Math.min(1200, Math.max(1, value)))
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
  const width = WINDOW_WIDTH
  const height = Math.max(1, measuredHeight)

  window.setBounds({
    x: Math.round(workArea.x + workArea.width - width - SCREEN_MARGIN),
    y: Math.round(workArea.y + workArea.height - height - SCREEN_MARGIN),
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

function setNotificationHover(id: number, hovering: boolean): void {
  const entry = visible.find((candidate) => candidate.item.id === id)
  if (!entry || entry.item.exiting) return

  if (hovering) pauseTimer(entry)
  else resumeTimer(entry)
}

function dismissNotification(id: number): void {
  const entry = visible.find((candidate) => candidate.item.id === id)
  if (!entry || entry.item.exiting) return

  clearTimer(entry)
  entry.item = { ...entry.item, exiting: true }
  renderState()

  // Give the card time to slide out before removing it and shrinking the window.
  setTimeout(() => {
    const index = visible.findIndex((candidate) => candidate.item.id === id)
    if (index === -1) return

    visible.splice(index, 1)
    fillFromQueue()
    renderState()
    maybeShow()
  }, EXIT_MS + 20)
}

function openNotification(id: number): void {
  const entry = visible.find((candidate) => candidate.item.id === id)
  if (!entry || entry.item.exiting) return

  openSectionHandler?.(entry.item.section)
  dismissNotification(id)
}

function showLegacy(payload: PendingNotification): void {
  if (!Notification.isSupported()) return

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
}

function isNotificationWindow(event: IpcMainEvent): boolean {
  return Boolean(
    notificationWindow &&
      !notificationWindow.isDestroyed() &&
      event.sender === notificationWindow.webContents
  )
}
