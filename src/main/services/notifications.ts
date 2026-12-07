import { BrowserWindow, nativeImage, Notification } from 'electron'
import iconPath from '../../../resources/icon.png?asset'

const appIcon = nativeImage.createFromPath(iconPath)

interface NotifyOptions {
  title: string
  body: string
}

/**
 * Native notification. Ignored on systems where it isn't supported.
 * Clicking the notification brings the main window to the front.
 */
export function notify({ title, body }: NotifyOptions): void {
  if (!Notification.isSupported()) return

  const notification = new Notification({
    title,
    body,
    icon: appIcon.isEmpty() ? undefined : appIcon
  })

  notification.on('click', () => {
    const window = BrowserWindow.getAllWindows().find((entry) => !entry.isDestroyed())
    if (!window) return

    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  })

  notification.show()
}
