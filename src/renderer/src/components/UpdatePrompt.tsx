import { Download, Package, RefreshCw, RotateCw } from 'lucide-react'
import type { UpdateCheckResult, UpdateProgress } from '@shared/types'
import { formatBytes } from '../lib/format'

interface UpdatePromptProps {
  updates: UpdateCheckResult
  applyingCatalog: boolean
  downloadingApp: boolean
  appReady: boolean
  progress: UpdateProgress | null
  onApplyCatalog: () => void
  onDownloadApp: () => void
  onInstallApp: () => void
  onDismiss: () => void
}

export function UpdatePrompt({
  updates,
  applyingCatalog,
  downloadingApp,
  appReady,
  progress,
  onApplyCatalog,
  onDownloadApp,
  onInstallApp,
  onDismiss
}: UpdatePromptProps) {
  const { app, catalog } = updates
  const percent = progress ? Math.max(0, Math.min(100, progress.percent)) : 0

  return (
    <section className="update-prompt" aria-label="Atualizações disponíveis">
      <header className="update-head">
        <span className="update-icon" aria-hidden="true">
          <RefreshCw size={20} strokeWidth={1.5} />
        </span>
        <div>
          <h1>Atualizações disponíveis</h1>
          <p className="muted small">Escolhe o que queres atualizar agora.</p>
        </div>
      </header>

      {catalog.available ? (
        <div className="update-block">
          <div className="update-block-head">
            <span className="badge">
              <Package size={11} strokeWidth={1.5} aria-hidden="true" />
              Lista
            </span>
            <strong>Versão {catalog.version}</strong>
          </div>

          {catalog.notes ? <p className="muted small">{catalog.notes}</p> : null}

          {typeof catalog.itemCount === 'number' ? (
            <p className="muted small">
              {catalog.itemCount} {catalog.itemCount === 1 ? 'item' : 'itens'} nesta lista.
            </p>
          ) : null}

          {catalog.blocked ? (
            <p className="update-warn">
              Esta lista precisa do zhub {catalog.minAppVersion} ou superior. Atualiza
              primeiro a app.
            </p>
          ) : (
            <div className="update-block-actions">
              <button
                type="button"
                className="button button-primary"
                disabled={applyingCatalog}
                onClick={onApplyCatalog}
              >
                <Download size={14} strokeWidth={1.5} aria-hidden="true" />
                {applyingCatalog ? 'A atualizar lista…' : 'Atualizar lista'}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {app.available ? (
        <div className="update-block">
          <div className="update-block-head">
            <span className="badge">
              <RotateCw size={11} strokeWidth={1.5} aria-hidden="true" />
              App
            </span>
            <strong>Versão {app.version}</strong>
          </div>

          {app.releaseNotes ? (
            <p className="muted small update-notes">{app.releaseNotes}</p>
          ) : null}

          {downloadingApp || appReady ? (
            <div className="progress-block">
              <div className="progress-track">
                <span
                  className="progress-fill"
                  style={{ width: `${appReady ? 100 : percent}%` }}
                />
              </div>
              <div className="progress-row">
                <span className="progress-label">
                  {appReady
                    ? 'Download concluído'
                    : progress && progress.total > 0
                      ? `${percent}% · ${formatBytes(progress.transferred)} de ${formatBytes(progress.total)}`
                      : 'A descarregar…'}
                </span>
              </div>
            </div>
          ) : null}

          <div className="update-block-actions">
            {appReady ? (
              <button type="button" className="button button-primary" onClick={onInstallApp}>
                <RotateCw size={14} strokeWidth={1.5} aria-hidden="true" />
                Reiniciar e instalar
              </button>
            ) : (
              <button
                type="button"
                className="button button-primary"
                disabled={downloadingApp}
                onClick={onDownloadApp}
              >
                <Download size={14} strokeWidth={1.5} aria-hidden="true" />
                {downloadingApp ? 'A descarregar…' : 'Descarregar atualização'}
              </button>
            )}
          </div>
        </div>
      ) : null}

      <footer className="update-actions">
        <button type="button" className="button" onClick={onDismiss}>
          {appReady ? 'Reiniciar mais tarde' : 'Continuar sem atualizar'}
        </button>
      </footer>
    </section>
  )
}
