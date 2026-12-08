import type { NotificationApi } from '@shared/types'

declare global {
  interface Window {
    notificationApi: NotificationApi
  }
}

export {}
