import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  AppInfo,
  CatalogItem,
  CatalogSnapshot,
  DownloadProgress,
  InstalledItem,
  Preferences,
  UpdateCheckResult,
  UpdateProgress
} from '@shared/types'
import { ConfirmDialog } from './components/ConfirmDialog'
import { Sidebar, type TabId } from './components/Sidebar'
import { Toast, type ToastMessage } from './components/Toast'
import { UpdatePrompt } from './components/UpdatePrompt'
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
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [booting, setBooting] = useState(true)
  const [bootMessage, setBootMessage] = useState('A carregar o zhub…')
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

  const notify = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info'): void => {
      setToast({ id: Date.now(), text, tone })
    },
    []
  )

  const closeToast = useCallback(() => setToast(null), [])

  const refreshInstalled = useCallback(async (): Promise<void> => {
    try {
      setInstalled(await window.zhub.listInstalled())
    } catch {
      // Mantém o último estado conhecido se a leitura falhar.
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
      notify(`Lista atualizada para ${next.version}.`)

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

        if (
          prompt &&
          (result.app.available ||
            (result.catalog.available && !result.catalog.blocked))
        ) {
          setShowUpdatePrompt(true)
        }

        if (
          result.catalog.available &&
          !result.catalog.blocked &&
          preferences?.autoApplyCatalogUpdates
        ) {
          await applyCatalogUpdate()
        }

        if (!result.app.available && !result.catalog.available) {
          const errors = [result.app.error, result.catalog.error].filter(Boolean)
          if (errors.length > 0 && !prompt) {
            setUpdateError(errors.join(' '))
          }
        }
      } catch (error) {
        setUpdateError(errorMessage(error))
      } finally {
        setCheckingUpdates(false)
      }
    },
    [applyCatalogUpdate, checkingUpdates, preferences?.autoApplyCatalogUpdates]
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
          setBootMessage('A procurar atualizações…')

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
    const unsubscribe = window.zhub.onDownloadProgress((next) => {
      setProgress((current) => ({ ...current, [next.itemId]: next }))

      if (next.state === 'done') {
        void refreshInstalled()
        notify(`${next.itemName} instalado.`)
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

        if (!/cancelada/i.test(message)) {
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
        notify(`${item.name} removido.`)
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

  const handleDownloadAppUpdate = useCallback(async (): Promise<void> => {
    if (appUpdateDownloading || appUpdateReady) return
    setAppUpdateDownloading(true)
    setAppUpdateProgress({ percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 })
    setUpdateError(null)

    try {
      await window.zhub.downloadAppUpdate()
      setAppUpdateReady(true)
      notify('Atualização da app descarregada. Reinicia para instalar.')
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

  if (fatal) {
    return (
      <div className="splash">
        <div className="splash-logo">!</div>
        <h1>Não foi possível abrir o zhub</h1>
        <p className="muted">{fatal}</p>
        <button
          type="button"
          className="button button-primary"
          onClick={() => window.location.reload()}
        >
          Tentar de novo
        </button>
      </div>
    )
  }

  if (booting || showUpdatePrompt) {
    return (
      <>
        <div className="splash">
          <div className="splash-brand">
            <div className="splash-logo">z</div>
            <div className="splash-brand-text">
              <strong>zhub</strong>
              <span>o teu hub</span>
            </div>
          </div>

          {showUpdatePrompt && updates ? (
            <UpdatePrompt
              updates={updates}
              applyingCatalog={applyingCatalog}
              downloadingApp={appUpdateDownloading}
              appReady={appUpdateReady}
              progress={appUpdateProgress}
              onApplyCatalog={() => void applyCatalogUpdate()}
              onDownloadApp={() => void handleDownloadAppUpdate()}
              onInstallApp={handleInstallAppUpdate}
              onDismiss={() => setShowUpdatePrompt(false)}
            />
          ) : (
            <div className="splash-status">
              <span className="splash-spinner" aria-hidden="true" />
              <p className="muted">{bootMessage}</p>
            </div>
          )}
        </div>

        {toast ? <Toast toast={toast} onClose={closeToast} /> : null}
      </>
    )
  }

  if (!preferences || !catalog) {
    return (
      <div className="splash">
        <div className="splash-logo">z</div>
        <p className="muted">A carregar o zhub…</p>
      </div>
    )
  }

  return (
    <div className="app">
      <Sidebar
        tab={tab}
        onTab={setTab}
        activeDownloads={activeDownloads}
        installedCount={installed.length}
        appVersion={info?.appVersion ?? ''}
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
            onDownloadAppUpdate={() => void handleDownloadAppUpdate()}
            onInstallAppUpdate={handleInstallAppUpdate}
            onApplyCatalogUpdate={() => void applyCatalogUpdate()}
            onOpenLibrary={handleOpenLibrary}
          />
        ) : null}
      </main>

      {toast ? <Toast toast={toast} onClose={closeToast} /> : null}

      {dialog?.kind === 'script' ? (
        <ConfirmDialog
          title="Executar script de instalação?"
          confirmLabel="Executar script"
          tone="danger"
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            const item = dialog.item
            setDialog(null)
            void performInstall(item)
          }}
        >
          <p>
            <strong>{dialog.item.name}</strong> vai executar um script no teu computador.
          </p>
          <p className="muted small">
            Só continua se confias na origem deste item. O script corre dentro da pasta da
            biblioteca, com um limite de 10 minutos, e o output fica registado em{' '}
            <code>install.log</code>.
          </p>
        </ConfirmDialog>
      ) : null}

      {dialog?.kind === 'uninstall' ? (
        <ConfirmDialog
          title="Remover item?"
          confirmLabel="Remover"
          tone="danger"
          onCancel={() => setDialog(null)}
          onConfirm={() => void confirmUninstall(dialog.item)}
        >
          <p>
            <strong>{dialog.item.name}</strong> e todos os ficheiros instalados serão
            apagados.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
