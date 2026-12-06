import type { DownloadState } from '@shared/types'

export const ACTIVE_STATES: DownloadState[] = [
  'queued',
  'downloading',
  'verifying',
  'installing'
]

export const STATE_LABEL: Record<DownloadState, string> = {
  queued: 'Na fila',
  downloading: 'A descarregar',
  verifying: 'A verificar',
  installing: 'A instalar',
  done: 'Concluído',
  error: 'Erro',
  cancelled: 'Cancelado'
}

export function isActiveState(state: DownloadState): boolean {
  return ACTIVE_STATES.includes(state)
}
