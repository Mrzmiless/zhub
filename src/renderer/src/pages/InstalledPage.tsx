import { FolderOpen, Library, Play, Trash2 } from 'lucide-react'
import type { InstalledItem } from '@shared/types'
import { KIND_ICON, KIND_LABEL } from '../lib/catalogMeta'
import { formatDate } from '../lib/format'

interface InstalledPageProps {
  installed: InstalledItem[]
  onLaunch: (item: InstalledItem) => void
  onReveal: (item: InstalledItem) => void
  onUninstall: (item: InstalledItem) => void
  onOpenLibrary: () => void
  onGoToCatalog: () => void
}

export function InstalledPage({
  installed,
  onLaunch,
  onReveal,
  onUninstall,
  onOpenLibrary,
  onGoToCatalog
}: InstalledPageProps) {
  const sorted = [...installed].sort((left, right) =>
    right.installedAt.localeCompare(left.installedAt)
  )

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Instalados</p>
          <h1>A tua biblioteca</h1>
          <p className="muted">Tudo o que já está pronto a usar neste computador.</p>
        </div>
        {installed.length > 0 ? (
          <button type="button" className="button" onClick={onOpenLibrary}>
            <FolderOpen size={14} strokeWidth={1.5} aria-hidden="true" />
            Abrir pasta
          </button>
        ) : null}
      </header>

      {sorted.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Library size={30} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <h2>Nada instalado ainda</h2>
          <p className="muted">Os itens que instalares aparecem aqui.</p>
          <button type="button" className="button button-primary" onClick={onGoToCatalog}>
            Explorar a loja
          </button>
        </div>
      ) : (
        <ul className="installed-list">
          {sorted.map((item) => {
            const KindIcon = KIND_ICON[item.kind]

            return (
              <li key={item.id} className="installed-row">
                <span className={`kind-badge kind-${item.kind}`} aria-hidden="true">
                  <KindIcon size={16} strokeWidth={1.5} />
                </span>

                <div className="installed-info">
                  <div className="installed-title">
                    <strong>{item.name}</strong>
                    <span className="badge">{KIND_LABEL[item.kind]}</span>
                  </div>
                  <p className="muted small">
                    v{item.version} · instalado a {formatDate(item.installedAt)}
                  </p>
                </div>

                <div className="installed-actions">
                  <button
                    type="button"
                    className="button button-primary button-small"
                    onClick={() => onLaunch(item)}
                  >
                    <Play size={12} strokeWidth={1.5} aria-hidden="true" />
                    {item.executablePath ? 'Abrir' : 'Ver ficheiros'}
                  </button>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => onReveal(item)}
                  >
                    <FolderOpen size={12} strokeWidth={1.5} aria-hidden="true" />
                    Pasta
                  </button>
                  <button
                    type="button"
                    className="button button-small button-danger"
                    onClick={() => onUninstall(item)}
                  >
                    <Trash2 size={12} strokeWidth={1.5} aria-hidden="true" />
                    Remover
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
