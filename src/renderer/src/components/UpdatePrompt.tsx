import { Download, Package, RefreshCw, RotateCw } from 'lucide-react'
import type { UpdateCheckResult, UpdateProgress } from '@shared/types'
import { formatBytes } from '../lib/format'

interface UpdatePromptProps {
  updates: UpdateCheckResult
  applyingCatalog: boolean
  downloadingApp: boolean
  appReady: boolean
  progress: UpdateProgress | null
  checking: boolean
  onApplyCatalog: () => void
  onDownloadApp: () => void
  onInstallApp: () => void
  onCheckAgain: () => void
  onDismiss: () => void
}

export function UpdatePrompt({
  updates,
  applyingCatalog,
  downloadingApp,
  appReady,
  progress,
  checking,
  onApplyCatalog,
  onDownloadApp,
  onInstallApp,
  onCheckAgain,
  onDismiss
}: UpdatePromptProps) {
  const { app, catalog } = updates
  const percent = progress ? Math.max(0, Math.min(100, progress.percent)) : 0

  return (
    <section className="update-prompt" aria-label="Updates available">
      <header className="update-head">
        <span className="update-icon" aria-hidden="true">
          <RefreshCw size={20} strokeWidth={1.5} />
        </span>
        <div>
          <h1>Updates are here</h1>
          <p className="muted small">Pick what you wanna update right now.</p>
        </div>
      </header>

      {catalog.available ? (
        <div className="update-block">
          <div className="update-block-head">
            <span className="badge">
              <Package size={11} strokeWidth={1.5} aria-hidden="true" />
              List
            </span>
            <strong>Version {catalog.version}</strong>
          </div>

          {catalog.notes ? <p className="muted small">{catalog.notes}</p> : null}

          {typeof catalog.itemCount === 'number' ? (
            <p className="muted small">
              {catalog.itemCount} {catalog.itemCount === 1 ? 'item' : 'items'} in this list.
            </p>
          ) : null}

          {catalog.blocked ? (
            <p className="update-warn">
              This list needs ZHUB {catalog.minAppVersion} or newer. Update the app
              first.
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
                {applyingCatalog ? 'Updating list…' : 'Update list'}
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
            <strong>Version {app.version}</strong>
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
                    ? 'Download complete'
                    : progress && progress.total > 0
                      ? `${percent}% · ${formatBytes(progress.transferred)} of ${formatBytes(progress.total)}`
                      : 'Downloading…'}
                </span>
              </div>
            </div>
          ) : null}

          <div className="update-block-actions">
            {appReady ? (
              <button type="button" className="button button-primary" onClick={onInstallApp}>
                <RotateCw size={14} strokeWidth={1.5} aria-hidden="true" />
                Restart and install
              </button>
            ) : (
              <button
                type="button"
                className="button button-primary"
                disabled={downloadingApp}
                onClick={onDownloadApp}
              >
                <Download size={14} strokeWidth={1.5} aria-hidden="true" />
                {downloadingApp ? 'Downloading…' : 'Download update'}
              </button>
            )}
          </div>
        </div>
      ) : null}

      <footer className="update-actions">
        <button
          type="button"
          className="button"
          disabled={checking}
          onClick={onCheckAgain}
        >
          <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
          {checking ? 'Checking…' : 'Check again'}
        </button>
        <button type="button" className="button" onClick={onDismiss}>
          {appReady ? 'Restart later' : 'Skip for now'}
        </button>
      </footer>
    </section>
  )
}
