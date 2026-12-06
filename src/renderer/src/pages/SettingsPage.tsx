import { useMemo, useState } from 'react'
import { CheckCircle2, Download, FolderOpen, RefreshCw, RotateCw } from 'lucide-react'
import type {
  AppInfo,
  CatalogSnapshot,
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
  onDownloadAppUpdate: () => void
  onInstallAppUpdate: () => void
  onApplyCatalogUpdate: () => void
  onOpenLibrary: () => void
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
  onDownloadAppUpdate,
  onInstallAppUpdate,
  onApplyCatalogUpdate,
  onOpenLibrary
}: SettingsPageProps) {
  const [saving, setSaving] = useState(false)
  const [confirmScripts, setConfirmScripts] = useState(false)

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
          <p className="eyebrow">Definições</p>
          <h1>Preferências do zhub</h1>
          <p className="muted">Tudo é guardado localmente neste computador.</p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>Tags da loja</h2>
            <span className="badge">
              {hiddenCount} {hiddenCount === 1 ? 'escondido' : 'escondidos'}
            </span>
          </div>
          <p className="muted small">
            Desativa uma tag para esconder da loja todos os itens que a usam. Podes voltar a
            ativá-la a qualquer momento.
          </p>

          {allTags.length === 0 ? (
            <p className="muted small">A lista ainda não tem tags.</p>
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
            <h2>Atualizações</h2>
            <button
              type="button"
              className="button button-small"
              disabled={checkingUpdates}
              onClick={onCheckUpdates}
            >
              <RefreshCw size={12} strokeWidth={1.5} aria-hidden="true" />
              {checkingUpdates ? 'A procurar…' : 'Procurar'}
            </button>
          </div>

          <div className="setting-row">
            <div>
              <strong>Procurar ao arrancar</strong>
              <p className="muted small">Verifica a app e a lista quando o zhub abre.</p>
            </div>
            <Toggle
              label="Procurar atualizações ao arrancar"
              checked={preferences.checkUpdatesOnStartup}
              disabled={saving}
              onChange={(checked) =>
                void save({ ...preferences, checkUpdatesOnStartup: checked })
              }
            />
          </div>

          <div className="setting-row">
            <div>
              <strong>Aplicar lista automaticamente</strong>
              <p className="muted small">
                Instala novas versões da lista sem perguntar. A app continua a pedir
                confirmação.
              </p>
            </div>
            <Toggle
              label="Aplicar atualizações da lista automaticamente"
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
                  Versão <strong>{appStatus.version}</strong> disponível.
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
                        ? 'Download concluído'
                        : appUpdateProgress && appUpdateProgress.total > 0
                          ? `${appPercent}% · ${formatBytes(appUpdateProgress.transferred)} de ${formatBytes(appUpdateProgress.total)}`
                          : 'A descarregar…'}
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
                      Reiniciar e instalar
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button button-primary button-small"
                      disabled={appUpdateDownloading}
                      onClick={onDownloadAppUpdate}
                    >
                      <Download size={12} strokeWidth={1.5} aria-hidden="true" />
                      {appUpdateDownloading ? 'A descarregar…' : 'Descarregar'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="muted small">
                {checkingUpdates
                  ? 'A verificar…'
                  : appStatus?.error
                    ? appStatus.error
                    : updates
                      ? 'A app está atualizada.'
                      : 'Ainda não verificaste nesta sessão.'}
              </p>
            )}
          </div>

          <div className="update-status">
            <div className="update-status-head">
              <span className="badge">
                <RefreshCw size={11} strokeWidth={1.5} aria-hidden="true" />
                Lista
              </span>
              <span className="muted small">
                {catalog.version} · {catalog.source === 'user' ? 'utilizador' : 'incluída'}
              </span>
            </div>

            {catalogStatus?.available ? (
              <>
                <p className="small">
                  Versão <strong>{catalogStatus.version}</strong>
                  {typeof catalogStatus.itemCount === 'number'
                    ? ` · ${catalogStatus.itemCount} itens`
                    : ''}
                </p>
                {catalogStatus.notes ? (
                  <p className="muted small update-notes">{catalogStatus.notes}</p>
                ) : null}

                {catalogStatus.blocked ? (
                  <p className="update-warn">
                    Precisa do zhub {catalogStatus.minAppVersion} ou superior.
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
                      {applyingCatalog ? 'A atualizar…' : 'Atualizar lista'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="muted small">
                {checkingUpdates
                  ? 'A verificar…'
                  : catalogStatus?.error
                    ? catalogStatus.error
                    : updates
                      ? 'A lista está atualizada.'
                      : 'Ainda não verificaste nesta sessão.'}
              </p>
            )}

            {catalog.updatedAt ? (
              <p className="muted small">Publicada a {formatDate(catalog.updatedAt)}.</p>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Scripts de instalação</h2>
            <span className={`badge${preferences.allowScripts ? ' badge-success' : ''}`}>
              {preferences.allowScripts ? 'Ativos' : 'Desativados'}
            </span>
          </div>
          <p className="muted small">
            Alguns itens podem instalar através de um script <code>.ps1</code>,{' '}
            <code>.cmd</code> ou <code>.bat</code>. Por omissão ficam bloqueados: só correm
            se ativares esta opção e confirmares cada instalação.
          </p>

          <div className="setting-row">
            <div>
              <strong>Permitir scripts</strong>
              <p className="muted small">
                Corre com timeout de 10 minutos e registo em <code>install.log</code>.
              </p>
            </div>
            <Toggle
              label="Permitir scripts de instalação"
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
            <li>Downloads apenas por HTTPS (ou localhost em desenvolvimento).</li>
            <li>Archives <code>.zip</code> e scripts exigem SHA-256 válido.</li>
            <li>Os ficheiros são escritos na biblioteca da app, nunca fora dela.</li>
            <li>O renderer está isolado, sem Node.js, com IPC tipado.</li>
          </ul>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Biblioteca</h2>
          </div>
          <p className="muted small">
            Os itens instalados ficam na pasta de dados da app, separados por item. Podes
            abri-la diretamente no explorador.
          </p>
          <div className="panel-actions">
            <button type="button" className="button" onClick={onOpenLibrary}>
              <FolderOpen size={14} strokeWidth={1.5} aria-hidden="true" />
              Abrir pasta da biblioteca
            </button>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Sobre</h2>
          </div>
          <dl className="info-list">
            <div>
              <dt>Versão da app</dt>
              <dd>{info?.appVersion ?? '—'}</dd>
            </div>
            <div>
              <dt>Versão da lista</dt>
              <dd>{catalog.version}</dd>
            </div>
            <div>
              <dt>Origem da lista</dt>
              <dd>{catalog.source === 'user' ? 'Atualizada pelo utilizador' : 'Incluída na app'}</dd>
            </div>
            <div>
              <dt>Electron</dt>
              <dd>{info?.electronVersion ?? '—'}</dd>
            </div>
            <div>
              <dt>Plataforma</dt>
              <dd>{info?.platform ?? '—'}</dd>
            </div>
          </dl>
        </section>
      </div>

      {confirmScripts ? (
        <ConfirmDialog
          title="Ativar scripts de instalação?"
          confirmLabel="Ativar scripts"
          tone="danger"
          onCancel={() => setConfirmScripts(false)}
          onConfirm={() => {
            setConfirmScripts(false)
            void save({ ...preferences, allowScripts: true })
          }}
        >
          <p>
            A partir de agora, itens que usem scripts podem executar comandos no teu
            computador.
          </p>
          <p className="muted small">
            O zhub continua a pedir confirmação antes de cada instalação por script. Ativa
            apenas se confias na origem da lista.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
