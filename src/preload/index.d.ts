import type { ZhubApi } from '@shared/types'

declare global {
  interface Window {
    zhub: ZhubApi
  }
}

export {}
