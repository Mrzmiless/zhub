import { useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FolderOpen,
  Info,
  RefreshCw,
  RotateCw
} from 'lucide-react'
import type {
  AppInfo,
  CatalogSnapshot,
  NotificationTone,
  Preferences,
  UpdateCheckResult,
  UpdateProgress
} from '@shared/types'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Toggle } from '../components/Toggle'
import { formatBytes, formatDate } from '../lib/format'

interface SettingsPageProps {
  preferences: Preferences
  info: AppInfo | null
  catalog: CatalogSnapshot
  updates: UpdateCheckResult | null
  checkingUpdates: boolean
  updateError: string | null
  appUpdateProgress: UpdateProgress | null
  appUpdateDownloading: boolean
  appUpdateReady: boolean
  applyingCatalog: boolean
  onSavePreferences: (preferences: Preferences) => Promise<void>
  onCheckUpdates: () => void
  onForceCheck: () => void
  onDownloadAppUpdate: () => void
  onInstallAppUpdate: () => void
  onApplyCatalogUpdate: () => void
  onOpenLibrary: () => void
  onOpenAdmin: () => void
  onTestNotification: (tone: NotificationTone) => void
}

export function SettingsPage({
  preferences,
  info,
  catalog,
  updates,
  checkingUpdates,
  updateError,
  appUpdateProgress,
  appUpdateDownloading,
  appUpdateReady,
  applyingCatalog,
  onSavePreferences,
  onCheckUpdates,
  onForceCheck,
  onDownloadAppUpdate,
  onInstallAppUpdate,
  onApplyCatalogUpdate,
  onOpenLibrary,
  onOpenAdmin,
  onTestNotification
}: SettingsPageProps) {
  const [saving, setSaving] = useState(false)
  const [confirmScripts, setConfirmScripts] = useState(false)
  const versionClicks = useRef(0)
  const versionTimer = useRef<number | null>(null)

  function handleVersionClick(): void {
    versionClicks.current += 1

    if (versionTimer.current !== null) {
      window.clearTimeout(versionTimer.current)
    }

    if (versionClicks.current >= 5) {
      versionClicks.current = 0
      onOpenAdmin()
      return
    }

    versionTimer.current = window.setTimeout(() => {
      versionClicks.current = 0
    }, 1500)
  }

  const allTags = useMemo(() => {
    const tags = new Set<string>(preferences.disabledTags)
    for (const item of catalog.items) {
      for (const tag of item.tags) tags.add(tag)
    }
    return [...tags].sort((left, right) => left.localeCompare(right))
  }, [catalog.items, preferences.disabledTags])

  const disabledTags = useMemo(
    () => new Set(preferences.disabledTags),
    [preferences.disabledTags]
  )

  const hiddenCount = catalog.items.filter((item) =>
    item.tags.some((tag) => disabledTags.has(tag))
  ).length

  async function save(next: Preferences): Promise<void> {
    if (saving) return
    setSaving(true)
    try {
      await onSavePreferences(next)
    } finally {
      setSaving(false)
    }
  }

  function toggleTag(tag: string): void {
    const nextTags = disabledTags.has(tag)
      ? preferences.disabledTags.filter((entry) => entry !== tag)
      : [...preferences.disabledTags, tag]

    void save({ ...preferences, disabledTags: nextTags })
  }

  const appStatus = updates?.app
  const catalogStatus = updates?.catalog
  const appPercent = appUpdateProgress
    ? Math.max(0, Math.min(100, appUpdateProgress.percent))
    : 0

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Settings</p>
          <h1>Your ZHUB setup</h1>
          <p className="muted">Everything stays saved on this PC.</p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>Store tags</h2>
            <span className="badge">
              {hiddenCount} hidden
            </span>
          </div>
          <p className="muted small">
            Turn a tag off to hide every item that uses it. You can flip it back on
            anytime.
          </p>

          {allTags.length === 0 ? (
            <p className="muted small">The list has no tags yet.</p>
          ) : (
            <div className="tag-grid">
              {allTags.map((tag) => {
                const enabled = !disabledTags.has(tag)
                const count = catalog.items.filter((item) => item.tags.includes(tag)).length

                return (
                  <button
                    key={tag}
                    type="button"
                    className={`tag-toggle${enabled ? ' is-on' : ''}`}
                    aria-pressed={enabled}
                    disabled={saving}
                    onClick={() => toggleTag(tag)}
                  >
                    <span className="tag-toggle-mark" aria-hidden="true">
                      {enabled ? <CheckCircle2 size={14} strokeWidth={1.5} /> : null}
                    </span>
                    <span className="tag-toggle-label">#{tag}</span>
                    <span className="tag-toggle-count">{count}</span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Updates</h2>
            <button
              type="button"
              className="button button-small"
              disabled={checkingUpdates}
              onClick={onCheckUpdates}
            >
              <RefreshCw size={12} strokeWidth={1.5} aria-hidden="true" />
              {checkingUpdates ? 'Checking…' : 'Check'}
            </button>
          </div>

          <div className="setting-row">
            <div>
              <strong>Check on startup</strong>
              <p className="muted small">Checks the app and the list when ZHUB opens.</p>
            </div>
            <Toggle
              label="Check for updates on startup"
              checked={preferences.checkUpdatesOnStartup}
              disabled={saving}
              onChange={(checked) =>
                void save({ ...preferences, checkUpdatesOnStartup: checked })
              }
            />
          </div>

          <div className="setting-row">
            <div>
              <strong>Auto-apply the list</strong>
              <p className="muted small">
                Applies new list versions without asking. App updates still ask first.
              </p>
            </div>
            <Toggle
              label="Auto-apply list updates"
              checked={preferences.autoApplyCatalogUpdates}
              disabled={saving}
              onChange={(checked) =>
                void save({ ...preferences, autoApplyCatalogUpdates: checked })
              }
            />
          </div>

          {updateError ? <p className="card-error">{updateError}</p> : null}

          <div className="update-status">
            <div className="update-status-head">
              <span className="badge">
                <RotateCw size={11} strokeWidth={1.5} aria-hidden="true" />
                App
              </span>
              <span className="muted small">v{info?.appVersion ?? '—'}</span>
            </div>

            {appStatus?.available ? (
              <>
                <p className="small">
                  Version <strong>{appStatus.version}</strong> is out.
                </p>
                {appStatus.releaseNotes ? (
                  <p className="muted small update-notes">{appStatus.releaseNotes}</p>
                ) : null}

                {appUpdateDownloading || appUpdateReady ? (
                  <div className="progress-block">
                    <div className="progress-track">
                      <span
                        className="progress-fill"
                        style={{ width: `${appUpdateReady ? 100 : appPercent}%` }}
                      />
                    </div>
                    <span className="progress-label">
                      {appUpdateReady
                        ? 'Download complete'
                        : appUpdateProgress && appUpdateProgress.total > 0
                          ? `${appPercent}% · ${formatBytes(appUpdateProgress.transferred)} of ${formatBytes(appUpdateProgress.total)}`
                          : 'Downloading…'}
                    </span>
                  </div>
                ) : null}

                <div className="panel-actions">
                  {appUpdateReady ? (
                    <button
                      type="button"
                      className="button button-primary button-small"
                      onClick={onInstallAppUpdate}
                    >
                      <RotateCw size={12} strokeWidth={1.5} aria-hidden="true" />
                      Restart and install
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button button-primary button-small"
                      disabled={appUpdateDownloading}
                      onClick={onDownloadAppUpdate}
                    >
                      <Download size={12} strokeWidth={1.5} aria-hidden="true" />
                      {appUpdateDownloading ? 'Downloading…' : 'Download'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="muted small">
                {checkingUpdates
                  ? 'Checking…'
                  : appStatus?.error
                    ? appStatus.error
                    : updates
                      ? 'The app is up to date.'
                      : "Haven't checked this session yet."}
              </p>
            )}
          </div>

          <div className="update-status">
            <div className="update-status-head">
              <span className="badge">
                <RefreshCw size={11} strokeWidth={1.5} aria-hidden="true" />
                List
              </span>
              <span className="muted small">
                {catalog.version} · {catalog.source === 'user' ? 'user' : 'bundled'}
              </span>
            </div>

            {catalogStatus?.available ? (
              <>
                <p className="small">
                  Version <strong>{catalogStatus.version}</strong>
                  {typeof catalogStatus.itemCount === 'number'
                    ? ` · ${catalogStatus.itemCount} items`
                    : ''}
                </p>
                {catalogStatus.notes ? (
                  <p className="muted small update-notes">{catalogStatus.notes}</p>
                ) : null}

                {catalogStatus.blocked ? (
                  <p className="update-warn">
                    Needs ZHUB {catalogStatus.minAppVersion} or newer.
                  </p>
                ) : (
                  <div className="panel-actions">
                    <button
                      type="button"
                      className="button button-primary button-small"
                      disabled={applyingCatalog}
                      onClick={onApplyCatalogUpdate}
                    >
                      <Download size={12} strokeWidth={1.5} aria-hidden="true" />
                      {applyingCatalog ? 'Updating…' : 'Update list'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="muted small">
                {checkingUpdates
                  ? 'Checking…'
                  : catalogStatus?.error
                    ? catalogStatus.error
                    : updates
                      ? 'The list is up to date.'
                      : "Haven't checked this session yet."}
              </p>
            )}

            {catalog.updatedAt ? (
              <p className="muted small">Published {formatDate(catalog.updatedAt)}.</p>
            ) : null}
          </div>

          <div className="admin-force-row">
            <button
              type="button"
              className="button button-primary"
              disabled={checkingUpdates}
              onClick={onForceCheck}
            >
              <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
              {checkingUpdates ? 'Checking…' : 'Force an update check'}
            </button>
            <p className="muted small">
              Checks the app and the list right now, skipping the 2-minute wait.
            </p>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Notifications</h2>
            <span className={`badge${!preferences.useLegacyNotifications ? ' badge-success' : ''}`}>
              {preferences.useLegacyNotifications ? 'Legacy' : 'Custom'}
            </span>
          </div>
          <p className="muted small">
            Custom popups appear at the bottom-right, never steal focus, and close
            after 5 seconds unless you hover them.
          </p>

          <div className="setting-row">
            <div>
              <strong>Use legacy notifications</strong>
              <p className="muted small">
                Turns off the custom popup and uses the system notifications instead.
              </p>
            </div>
            <Toggle
              label="Use legacy notifications"
              checked={preferences.useLegacyNotifications}
              disabled={saving}
              onChange={(checked) =>
                void save({ ...preferences, useLegacyNotifications: checked })
              }
            />
          </div>

          <div className="setting-row">
            <div>
              <strong>Notification sound</strong>
              <p className="muted small">
                Plays the bundled notification sound for both custom and legacy
                notifications.
              </p>
            </div>
            <Toggle
              label="Notification sound"
              checked={preferences.notificationSound}
              disabled={saving}
              onChange={(checked) =>
                void save({ ...preferences, notificationSound: checked })
              }
            />
          </div>

          <div className="panel-actions notification-test-actions">
            <button
              type="button"
              className="button button-small"
              onClick={() => onTestNotification('info')}
            >
              <Info size={12} strokeWidth={1.5} aria-hidden="true" />
              Test info
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => onTestNotification('success')}
            >
              <CheckCircle2 size={12} strokeWidth={1.5} aria-hidden="true" />
              Test success
            </button>
            <button
              type="button"
              className="button button-small"
              onClick={() => onTestNotification('error')}
            >
              <AlertCircle size={12} strokeWidth={1.5} aria-hidden="true" />
              Test error
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Install scripts</h2>
            <span className={`badge${preferences.allowScripts ? ' badge-success' : ''}`}>
              {preferences.allowScripts ? 'On' : 'Off'}
            </span>
          </div>
          <p className="muted small">
            Some items install through a <code>.ps1</code>, <code>.cmd</code> or{' '}
            <code>.bat</code> script. They&apos;re blocked by default: they only run if
            you turn this on and confirm every install.
          </p>

          <div className="setting-row">
            <div>
              <strong>Allow scripts</strong>
              <p className="muted small">
                Runs with a 10-minute timeout and logs to <code>install.log</code>.
              </p>
            </div>
            <Toggle
              label="Allow install scripts"
              checked={preferences.allowScripts}
              disabled={saving}
              onChange={(checked) => {
                if (checked) {
                  setConfirmScripts(true)
                  return
                }
                void save({ ...preferences, allowScripts: false })
              }}
            />
          </div>

          <ul className="checklist">
            <li>Downloads only over HTTPS</li>
            <li>Archives are protected against path traversal and symlinks.</li>
            <li>Files only ever get written inside the app library.</li>
            <li>The renderer is sandboxed</li>
          </ul>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Library</h2>
          </div>
          <p className="muted small">
            Installed items live in the app&apos;s data folder, one folder per item. Open
            it straight from here.
          </p>
          <div className="panel-actions">
            <button type="button" className="button" onClick={onOpenLibrary}>
              <FolderOpen size={14} strokeWidth={1.5} aria-hidden="true" />
              Open library folder
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>About</h2>
          </div>
          <dl className="info-list">
            <div>
              <dt>App version</dt>
              <dd>
                <button
                  type="button"
                  className="link-button"
                  onClick={handleVersionClick}
                >
                  {info?.appVersion ?? '—'}
                </button>
              </dd>
            </div>
            <div>
              <dt>List version</dt>
              <dd>{catalog.version}</dd>
            </div>
            <div>
              <dt>List source</dt>
              <dd>{catalog.source === 'user' ? 'Updated by you' : 'Bundled with the app'}</dd>
            </div>
            <div>
              <dt>Electron</dt>
              <dd>{info?.electronVersion ?? '—'}</dd>
            </div>
            <div>
              <dt>Platform</dt>
              <dd>{info?.platform ?? '—'}</dd>
            </div>
          </dl>
        </section>
      </div>

      {confirmScripts ? (
        <ConfirmDialog
          title="Turn on install scripts?"
          confirmLabel="Turn on scripts"
          tone="danger"
          onCancel={() => setConfirmScripts(false)}
          onConfirm={() => {
            setConfirmScripts(false)
            void save({ ...preferences, allowScripts: true })
          }}
        >
          <p>
            From now on, items that use scripts can run commands on your PC.
          </p>
          <p className="muted small">
            ZHUB still asks before every script install. Only turn this on if you trust
            where the list comes from.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
