import { Download } from 'lucide-react'
import type { DownloadProgress } from '@shared/types'
import { isActiveState, STATE_LABEL } from '../lib/downloads'
import { formatBytes } from '../lib/format'

interface DownloadsPageProps {
  progress: Record<string, DownloadProgress>
  onCancel: (id: string) => void
  onGoToCatalog: () => void
}

const STATE_ORDER: Record<DownloadProgress['state'], number> = {
  downloading: 0,
  verifying: 1,
  installing: 2,
  queued: 3,
  error: 4,
  done: 5,
  cancelled: 6
}

export function DownloadsPage({ progress, onCancel, onGoToCatalog }: DownloadsPageProps) {
  const entries = Object.values(progress).sort(
    (left, right) => STATE_ORDER[left.state] - STATE_ORDER[right.state]
  )

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Downloads</p>
          <h1>Transferências</h1>
          <p className="muted">Acompanha o que está a ser descarregado e instalado.</p>
        </div>
      </header>

      {entries.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Download size={30} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <h2>Ainda não há downloads</h2>
          <p className="muted">Escolhe um item na loja para começar.</p>
          <button type="button" className="button button-primary" onClick={onGoToCatalog}>
            Ir para a loja
          </button>
        </div>
      ) : (
        <ul className="download-list">
          {entries.map((entry) => {
            const active = isActiveState(entry.state)
            return (
              <li key={entry.itemId} className={`download-row state-${entry.state}`}>
                <div className="download-main">
                  <div className="download-head">
                    <strong>{entry.itemName}</strong>
                    <span className={`status-pill status-${entry.state}`}>
                      {STATE_LABEL[entry.state]}
                    </span>
                  </div>

                  <div className="progress-track">
                    <span
                      className="progress-fill"
                      style={{
                        width: `${Math.max(
                          entry.percent,
                          entry.state === 'queued' ? 4 : 0
                        )}%`
                      }}
                    />
                  </div>

                  <div className="download-meta">
                    <span>
                      {formatBytes(entry.receivedBytes)}
                      {entry.totalBytes > 0 ? ` / ${formatBytes(entry.totalBytes)}` : ''}
                      {entry.state === 'downloading' ? ` · ${entry.percent}%` : ''}
                    </span>
                    {active ? (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => onCancel(entry.itemId)}
                      >
                        Cancelar
                      </button>
                    ) : null}
                  </div>

                  {entry.error ? <p className="card-error">{entry.error}</p> : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
