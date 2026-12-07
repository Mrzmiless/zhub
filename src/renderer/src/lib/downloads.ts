import type { DownloadState } from '@shared/types'

export const ACTIVE_STATES: DownloadState[] = [
  'queued',
  'downloading',
  'verifying',
  'installing'
]

export const STATE_LABEL: Record<DownloadState, string> = {
  queued: 'Queued',
  downloading: 'Downloading',
  verifying: 'Verifying',
  installing: 'Installing',
  done: 'Done',
  error: 'Error',
  cancelled: 'Cancelled'
}

export function isActiveState(state: DownloadState): boolean {
  return ACTIVE_STATES.includes(state)
}
