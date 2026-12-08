import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  AppInfo,
  AppSection,
  CatalogItem,
  CatalogSnapshot,
  DownloadProgress,
  InstalledItem,
  NotificationTone,
  Preferences,
  UpdateCheckResult,
  UpdateProgress
} from '@shared/types'
import { AdminUnlockDialog } from './components/AdminUnlockDialog'
import { ConfirmDialog } from './components/ConfirmDialog'
import { Sidebar, TAB_LABELS, type TabId } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { UpdatePrompt } from './components/UpdatePrompt'
import { AdminPage } from './pages/AdminPage'
import { CatalogPage } from './pages/CatalogPage'
import { DownloadsPage } from './pages/DownloadsPage'
import { InstalledPage } from './pages/InstalledPage'
import { SettingsPage } from './pages/SettingsPage'
import { isActiveState } from './lib/downloads'
import { errorMessage } from './lib/format'

type DialogState =
  | { kind: 'script'; item: CatalogItem }
  | { kind: 'uninstall'; item: InstalledItem }
  | null

export default function App() {
  const [tab, setTab] = useState<TabId>('catalog')
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  const [catalog, setCatalog] = useState<CatalogSnapshot | null>(null)
  const [installed, setInstalled] = useState<InstalledItem[]>([])
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({})
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [booting, setBooting] = useState(true)
  const [bootMessage, setBootMessage] = useState('Loading ZHUB…')
  const [fatal, setFatal] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)

  const [updates, setUpdates] = useState<UpdateCheckResult | null>(null)
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [showUpdatePrompt, setShowUpdatePrompt] = useState(false)
  const [appUpdateProgress, setAppUpdateProgress] = useState<UpdateProgress | null>(null)
  const [appUpdateDownloading, setAppUpdateDownloading] = useState(false)
  const [appUpdateReady, setAppUpdateReady] = useState(false)
  const [applyingCatalog, setApplyingCatalog] = useState(false)

  const [adminUnlocked, setAdminUnlocked] = useState(false)
  const [adminPromptOpen, setAdminPromptOpen] = useState(false)
  const [adminConfigured, setAdminConfigured] = useState(false)
  const [adminBusy, setAdminBusy] = useState(false)
  const [adminError, setAdminError] = useState<string | null>(null)

  const notify = useCallback(
    (
      text: string,
      tone: 'info' | 'success' | 'error' = 'info',
      section?: AppSection
    ): void => {
      const title =
        tone === 'error' ? 'Something went wrong' : tone === 'success' ? 'Done' : 'ZHUB'

      void window.zhub
        .showNotification({ title, body: text, tone, section })
        .catch(() => undefined)
    },
    []
  )

  const openAdmin = useCallback((): void => {
    if (adminUnlocked) {
      setTab('admin')
      return
    }

    setAdminPromptOpen(true)
    setAdminError(null)
    void window.zhub
      .adminIsConfigured()
      .then(setAdminConfigured)
      .catch(() => setAdminConfigured(false))
  }, [adminUnlocked])

  const unlockAdmin = useCallback(
    async (password: string): Promise<void> => {
      setAdminBusy(true)
      setAdminError(null)

      try {
        const valid = await window.zhub.adminUnlock(password)
        if (!valid) {
          setAdminError('Wrong password.')
          return
        }

        setAdminUnlocked(true)
        setAdminPromptOpen(false)
        setTab('admin')
        notify('Admin unlocked.')
      } catch (error) {
        setAdminError(errorMessage(error))
      } finally {
        setAdminBusy(false)
      }
    },
    [notify]
  )

  const lockAdmin = useCallback((): void => {
    setAdminUnlocked(false)
    setTab('settings')
    notify('Admin locked.')
  }, [notify])

  const refreshInstalled = useCallback(async (): Promise<void> => {
    try {
      setInstalled(await window.zhub.listInstalled())
    } catch {
      // Keep the last known state if reading fails.
    }
  }, [])

  const applyCatalogUpdate = useCallback(async (): Promise<void> => {
    if (applyingCatalog) return
    setApplyingCatalog(true)

    try {
      const next = await window.zhub.applyCatalogUpdate()
      setCatalog(next)
      setUpdates((current) =>
        current
          ? { ...current, catalog: { available: false, version: next.version } }
          : current
      )
      notify(`List updated to ${next.version}.`, 'success', 'catalog')

      if (updates && !updates.app.available) {
        setShowUpdatePrompt(false)
      }
    } catch (error) {
      notify(errorMessage(error), 'error')
    } finally {
      setApplyingCatalog(false)
    }
  }, [applyingCatalog, notify, updates])

  const runUpdateCheck = useCallback(
    async (prompt: boolean): Promise<void> => {
      if (checkingUpdates) return
      setCheckingUpdates(true)
      setUpdateError(null)

      try {
        const result = await window.zhub.checkUpdates()
        setUpdates(result)

        if (prompt) {
          setShowUpdatePrompt(
            result.app.available ||
              (result.catalog.available && !result.catalog.blocked)
          )
        }

        if (
          result.catalog.available &&
          !result.catalog.blocked &&
          preferences?.autoApplyCatalogUpdates
        ) {
          await applyCatalogUpdate()
        }

        if (
          !result.app.available &&
          !(result.catalog.available && !result.catalog.blocked)
        ) {
          const errors = [result.app.error, result.catalog.error].filter(Boolean)
          if (errors.length > 0) {
            setUpdateError(errors.join(' '))
          } else if (prompt) {
            notify('ZHUB is up to date. Nothing new.', 'info', 'settings')
          }
        }
      } catch (error) {
        setUpdateError(errorMessage(error))
      } finally {
        setCheckingUpdates(false)
      }
    },
    [applyCatalogUpdate, checkingUpdates, notify, preferences?.autoApplyCatalogUpdates]
  )

  useEffect(() => {
    let disposed = false

    async function boot(): Promise<void> {
      try {
        const [nextPreferences, nextCatalog, nextInstalled, nextInfo] = await Promise.all([
          window.zhub.getPreferences(),
          window.zhub.getCatalog(),
          window.zhub.listInstalled(),
          window.zhub.getAppInfo()
        ])

        if (disposed) return
        setPreferences(nextPreferences)
        setCatalog(nextCatalog)
        setInstalled(nextInstalled)
        setInfo(nextInfo)

        if (nextPreferences.checkUpdatesOnStartup) {
          setBootMessage('Checking for updates…')

          try {
            const result = await window.zhub.checkUpdates()
            if (disposed) return

            let effective = result

            if (
              nextPreferences.autoApplyCatalogUpdates &&
              result.catalog.available &&
              !result.catalog.blocked
            ) {
              try {
                const applied = await window.zhub.applyCatalogUpdate()
                if (disposed) return
                setCatalog(applied)
                effective = {
                  ...result,
                  catalog: { available: false, version: applied.version }
                }
              } catch (error) {
                if (!disposed) setUpdateError(errorMessage(error))
              }
            }

            setUpdates(effective)

            if (effective.app.available || effective.catalog.available) {
              setShowUpdatePrompt(true)
            }
          } catch (error) {
            if (!disposed) setUpdateError(errorMessage(error))
          }
        }
      } catch (error) {
        if (!disposed) setFatal(errorMessage(error))
      } finally {
        if (!disposed) setBooting(false)
      }
    }

    void boot()
    return () => {
      disposed = true
    }
  }, [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (
        event.ctrlKey &&
        event.shiftKey &&
        event.altKey &&
        event.key.toLowerCase() === 'a'
      ) {
        event.preventDefault()
        openAdmin()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [openAdmin])

  useEffect(() => {
    return window.zhub.onNavigate((section) => {
      setShowUpdatePrompt(false)

      if (section === 'admin') {
        openAdmin()
        return
      }

      setTab(section)
    })
  }, [openAdmin])

  useEffect(() => {
    const unsubscribe = window.zhub.onDownloadProgress((next) => {
      setProgress((current) => ({ ...current, [next.itemId]: next }))

      if (next.state === 'done') {
        void refreshInstalled()
        notify(`${next.itemName} installed.`, 'success', 'installed')
      }
    })

    return unsubscribe
  }, [notify, refreshInstalled])

  useEffect(() => {
    const unsubscribe = window.zhub.onUpdateProgress((next) => {
      setAppUpdateProgress(next)
    })

    return unsubscribe
  }, [])

  useEffect(() => {
    return window.zhub.onUpdatesChecked(({ result, hasNew }) => {
      setUpdates(result)

      if (hasNew) {
        setShowUpdatePrompt(true)
      }
    })
  }, [])

  const activeDownloads = useMemo(
    () => Object.values(progress).filter((entry) => isActiveState(entry.state)).length,
    [progress]
  )

  const performInstall = useCallback(
    async (item: CatalogItem): Promise<void> => {
      setProgress((current) => ({
        ...current,
        [item.id]: {
          itemId: item.id,
          itemName: item.name,
          state: 'queued',
          receivedBytes: 0,
          totalBytes: item.sizeBytes ?? 0,
          percent: 0
        }
      }))

      try {
        await window.zhub.install(item.id)
      } catch (error) {
        const message = errorMessage(error)

        setProgress((current) => {
          const entry = current[item.id]
          if (!entry || entry.state !== 'queued') return current
          return { ...current, [item.id]: { ...entry, state: 'error', error: message } }
        })

        if (!/cancel/i.test(message)) {
          notify(`${item.name}: ${message}`, 'error')
        }
      }
    },
    [notify]
  )

  const handleInstall = useCallback(
    (item: CatalogItem): void => {
      if (item.install.type === 'script') {
        setDialog({ kind: 'script', item })
        return
      }
      void performInstall(item)
    },
    [performInstall]
  )

  const handleCancel = useCallback((id: string): void => {
    void window.zhub.cancelInstall(id)
  }, [])

  const handleLaunch = useCallback(
    async (item: InstalledItem): Promise<void> => {
      try {
        await window.zhub.launch(item.id)
      } catch (error) {
        notify(errorMessage(error), 'error')
      }
    },
    [notify]
  )

  const handleReveal = useCallback(
    async (item: InstalledItem): Promise<void> => {
      try {
        await window.zhub.reveal(item.id)
      } catch (error) {
        notify(errorMessage(error), 'error')
      }
    },
    [notify]
  )

  const handleUninstall = useCallback((item: InstalledItem): void => {
    setDialog({ kind: 'uninstall', item })
  }, [])

  const confirmUninstall = useCallback(
    async (item: InstalledItem): Promise<void> => {
      setDialog(null)

      try {
        await window.zhub.uninstall(item.id)
        setProgress((current) => {
          const next = { ...current }
          delete next[item.id]
          return next
        })
        await refreshInstalled()
        notify(`${item.name} removed.`, 'success', 'installed')
      } catch (error) {
        notify(errorMessage(error), 'error')
      }
    },
    [notify, refreshInstalled]
  )

  const handleOpenLibrary = useCallback(async (): Promise<void> => {
    try {
      await window.zhub.openLibrary()
    } catch (error) {
      notify(errorMessage(error), 'error')
    }
  }, [notify])

  const handleSavePreferences = useCallback(
    async (next: Preferences): Promise<void> => {
      try {
        const saved = await window.zhub.savePreferences(next)
        setPreferences(saved)
      } catch (error) {
        notify(errorMessage(error), 'error')
      }
    },
    [notify]
  )

  const handleTestNotification = useCallback((tone: NotificationTone): void => {
    void window.zhub.testNotification(tone)
  }, [])

  const handleDownloadAppUpdate = useCallback(async (): Promise<void> => {
    if (appUpdateDownloading || appUpdateReady) return
    setAppUpdateDownloading(true)
    setAppUpdateProgress({ percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 })
    setUpdateError(null)

    try {
      await window.zhub.downloadAppUpdate()
      setAppUpdateReady(true)
      notify('App update downloaded. Restart to install.', 'success', 'settings')
    } catch (error) {
      notify(errorMessage(error), 'error')
    } finally {
      setAppUpdateDownloading(false)
    }
  }, [appUpdateDownloading, appUpdateReady, notify])

  const handleInstallAppUpdate = useCallback((): void => {
    try {
      window.zhub.quitAndInstall()
    } catch (error) {
      notify(errorMessage(error), 'error')
    }
  }, [notify])

  const section = fatal
    ? 'Error'
    : showUpdatePrompt
      ? 'Updates'
      : booting
        ? 'Starting'
        : TAB_LABELS[tab]

  if (fatal) {
    return (
      <div className="app-shell">
        <TitleBar section={section} />
        <div className="splash">
          <div className="splash-logo">!</div>
          <h1>Couldn&apos;t open ZHUB</h1>
          <p className="muted">{fatal}</p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  if (booting || showUpdatePrompt) {
    return (
      <div className="app-shell">
        <TitleBar section={section} />
        <div className="splash">
          <div className="splash-brand">
            <div className="splash-logo">Z</div>
            <div className="splash-brand-text">
              <strong>ZHUB</strong>
              <span>{window.zhub.appVersion ? `V${window.zhub.appVersion}` : '...'}</span>
            </div>
          </div>

          {showUpdatePrompt && updates ? (
            <UpdatePrompt
              updates={updates}
              applyingCatalog={applyingCatalog}
              downloadingApp={appUpdateDownloading}
              appReady={appUpdateReady}
              progress={appUpdateProgress}
              checking={checkingUpdates}
              onApplyCatalog={() => void applyCatalogUpdate()}
              onDownloadApp={() => void handleDownloadAppUpdate()}
              onInstallApp={handleInstallAppUpdate}
              onCheckAgain={() => void runUpdateCheck(true)}
              onDismiss={() => setShowUpdatePrompt(false)}
            />
          ) : (
            <div className="splash-status">
              <span className="splash-spinner" aria-hidden="true" />
              <p className="muted">{bootMessage}</p>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (!preferences || !catalog) {
    return (
      <div className="app-shell">
        <TitleBar section={section} />
        <div className="splash">
          <div className="splash-logo">Z</div>
          <p className="muted">Loading ZHUB…</p>
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <TitleBar section={section} />
      <div className="app">
        <Sidebar
          tab={tab}
          onTab={setTab}
          activeDownloads={activeDownloads}
          installedCount={installed.length}
          appVersion={window.zhub.appVersion}
          showAdmin={adminUnlocked}
        />

        <main className="main">
          {tab === 'catalog' ? (
            <CatalogPage
              catalog={catalog.items}
              catalogVersion={catalog.version}
              preferences={preferences}
              installed={installed}
              progress={progress}
              onInstall={handleInstall}
              onCancel={handleCancel}
              onOpenSettings={() => setTab('settings')}
            />
          ) : null}

          {tab === 'downloads' ? (
            <DownloadsPage
              progress={progress}
              onCancel={handleCancel}
              onGoToCatalog={() => setTab('catalog')}
            />
          ) : null}

          {tab === 'installed' ? (
            <InstalledPage
              installed={installed}
              onLaunch={handleLaunch}
              onReveal={handleReveal}
              onUninstall={handleUninstall}
              onOpenLibrary={handleOpenLibrary}
              onGoToCatalog={() => setTab('catalog')}
            />
          ) : null}

          {tab === 'settings' ? (
            <SettingsPage
              preferences={preferences}
              info={info}
              catalog={catalog}
              updates={updates}
              checkingUpdates={checkingUpdates}
              updateError={updateError}
              appUpdateProgress={appUpdateProgress}
              appUpdateDownloading={appUpdateDownloading}
              appUpdateReady={appUpdateReady}
              applyingCatalog={applyingCatalog}
              onSavePreferences={handleSavePreferences}
              onCheckUpdates={() => void runUpdateCheck(false)}
              onForceCheck={() => void runUpdateCheck(true)}
              onDownloadAppUpdate={() => void handleDownloadAppUpdate()}
              onInstallAppUpdate={handleInstallAppUpdate}
              onApplyCatalogUpdate={() => void applyCatalogUpdate()}
              onOpenLibrary={handleOpenLibrary}
              onOpenAdmin={openAdmin}
              onTestNotification={handleTestNotification}
            />
          ) : null}

          {tab === 'admin' && adminUnlocked ? (
            <AdminPage
              initialCatalog={catalog}
              onClose={lockAdmin}
              onNotify={notify}
            />
          ) : null}
        </main>

        {dialog?.kind === 'script' ? (
          <ConfirmDialog
            title="Run install script?"
            confirmLabel="Run script"
            tone="danger"
            onCancel={() => setDialog(null)}
            onConfirm={() => {
              const item = dialog.item
              setDialog(null)
              void performInstall(item)
            }}
          >
            <p>
              <strong>{dialog.item.name}</strong> is going to run a script on your PC.
            </p>
            <p className="muted small">
              Only continue if you trust where this item came from. The script runs inside
              the library folder, has a 10-minute limit, and its output is saved to{' '}
              <code>install.log</code>.
            </p>
          </ConfirmDialog>
        ) : null}

        {dialog?.kind === 'uninstall' ? (
          <ConfirmDialog
            title="Remove item?"
            confirmLabel="Remove"
            tone="danger"
            onCancel={() => setDialog(null)}
            onConfirm={() => void confirmUninstall(dialog.item)}
          >
            <p>
              <strong>{dialog.item.name}</strong> and all its installed files will be
              deleted.
            </p>
          </ConfirmDialog>
        ) : null}

        {adminPromptOpen ? (
          <AdminUnlockDialog
            configured={adminConfigured}
            busy={adminBusy}
            error={adminError}
            onSubmit={(password) => void unlockAdmin(password)}
            onCancel={() => setAdminPromptOpen(false)}
          />
        ) : null}
      </div>
    </div>
  )
}
