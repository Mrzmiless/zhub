import { useMemo, useState } from 'react'
import { Inbox, Search, SearchX } from 'lucide-react'
import type {
  CatalogItem,
  DownloadProgress,
  InstalledItem,
  ItemKind,
  Preferences
} from '@shared/types'
import { isNewerVersion } from '@shared/version'
import { KIND_ICON, KIND_LABEL, KINDS } from '../lib/catalogMeta'
import { isActiveState, STATE_LABEL } from '../lib/downloads'
import { formatBytes } from '../lib/format'

interface CatalogPageProps {
  catalog: CatalogItem[]
  catalogVersion: string
  preferences: Preferences
  installed: InstalledItem[]
  progress: Record<string, DownloadProgress>
  onInstall: (item: CatalogItem) => void
  onCancel: (id: string) => void
  onOpenSettings: () => void
}

type KindFilter = 'all' | ItemKind

export function CatalogPage({
  catalog,
  catalogVersion,
  preferences,
  installed,
  progress,
  onInstall,
  onCancel,
  onOpenSettings
}: CatalogPageProps) {
  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [tagFilter, setTagFilter] = useState<string | null>(null)

  const installedById = useMemo(
    () => new Map(installed.map((item) => [item.id, item])),
    [installed]
  )

  const disabledTags = useMemo(
    () => new Set(preferences.disabledTags),
    [preferences.disabledTags]
  )

  const visibleCatalog = useMemo(
    () => catalog.filter((item) => !item.tags.some((tag) => disabledTags.has(tag))),
    [catalog, disabledTags]
  )

  const hiddenCount = catalog.length - visibleCatalog.length

  const visibleTags = useMemo(() => {
    const tags = new Set<string>()
    for (const item of visibleCatalog) {
      for (const tag of item.tags) tags.add(tag)
    }
    return [...tags].sort((left, right) => left.localeCompare(right))
  }, [visibleCatalog])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()

    return visibleCatalog.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false
      if (tagFilter && !item.tags.includes(tagFilter)) return false
      if (!term) return true
      return [item.name, item.description, item.author ?? '', ...item.tags]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [visibleCatalog, kindFilter, tagFilter, query])

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Store</p>
          <h1>Here&apos;s the stuff</h1>
          <p className="muted">
            List {catalogVersion} · games, apps and packs, ready to grab.
          </p>
        </div>
        <div className="search-field">
          <Search size={15} strokeWidth={1.5} aria-hidden="true" />
          <input
            className="search"
            type="search"
            placeholder="Search the catalog…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </header>

      <div className="filter-row">
        <button
          type="button"
          className={`chip${kindFilter === 'all' ? ' is-active' : ''}`}
          onClick={() => setKindFilter('all')}
        >
          All
          <span className="chip-count">{visibleCatalog.length}</span>
        </button>
        {KINDS.map((kind) => {
          const count = visibleCatalog.filter((item) => item.kind === kind).length
          if (count === 0) return null
          const KindIcon = KIND_ICON[kind]
          return (
            <button
              key={kind}
              type="button"
              className={`chip${kindFilter === kind ? ' is-active' : ''}`}
              onClick={() => setKindFilter(kind)}
            >
              <KindIcon size={13} strokeWidth={1.5} aria-hidden="true" />
              {KIND_LABEL[kind]}
              <span className="chip-count">{count}</span>
            </button>
          )
        })}
      </div>

      {visibleTags.length > 0 ? (
        <div className="filter-row filter-row-tags">
          <span className="filter-label">Tags</span>
          {visibleTags.map((tag) => {
            const count = visibleCatalog.filter((item) => item.tags.includes(tag)).length
            return (
              <button
                key={tag}
                type="button"
                className={`chip${tagFilter === tag ? ' is-active' : ''}`}
                onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
              >
                #{tag}
                <span className="chip-count">{count}</span>
              </button>
            )
          })}
        </div>
      ) : null}

      {hiddenCount > 0 ? (
        <p className="hidden-note">
          {hiddenCount} {hiddenCount === 1 ? 'item' : 'items'} hidden by your
          preferences.
          <button type="button" className="link-button" onClick={onOpenSettings}>
            Manage tags
          </button>
        </p>
      ) : null}

      {catalog.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Inbox size={30} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <h2>The list is empty</h2>
          <p className="muted">Check Settings for a list update.</p>
          <button type="button" className="ghost" onClick={onOpenSettings}>
            Open Settings
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">
            <SearchX size={30} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <h2>Nothing found</h2>
          <p className="muted">Try another search or switch up the filters.</p>
        </div>
      ) : (
        <div className="card-grid">
          {filtered.map((item) => {
            const entry = progress[item.id]
            const busy = entry !== undefined && isActiveState(entry.state)
            const installedEntry = installedById.get(item.id)
            const canUpdate =
              installedEntry !== undefined && isNewerVersion(item.version, installedEntry.version)
            const scriptLocked =
              item.install.type === 'script' && !preferences.allowScripts
            const KindIcon = KIND_ICON[item.kind]

            return (
              <article key={item.id} className="card">
                <div className="card-top">
                  <span className={`kind-badge kind-${item.kind}`} aria-hidden="true">
                    <KindIcon size={16} strokeWidth={1.5} />
                  </span>
                  <span className="badge">{KIND_LABEL[item.kind]}</span>
                  {installedEntry ? <span className="badge badge-success">Installed</span> : null}
                  {item.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className="badge badge-tag">
                      #{tag}
                    </span>
                  ))}
                  {item.tags.length > 3 ? (
                    <span className="badge">+{item.tags.length - 3}</span>
                  ) : null}
                </div>

                <h2 className="card-title">{item.name}</h2>
                <p className="card-desc">{item.description}</p>

                <div className="card-meta">
                  <span>v{item.version}</span>
                  {item.sizeBytes ? <span>{formatBytes(item.sizeBytes)}</span> : null}
                  {item.author ? <span>{item.author}</span> : null}
                  {item.install.type !== 'download' ? (
                    <span>{item.install.type === 'archive' ? 'zip' : 'script'}</span>
                  ) : null}
                </div>

                <div className="card-action">
                  {scriptLocked ? (
                    <button type="button" className="button" onClick={onOpenSettings}>
                      Enable scripts in Settings
                    </button>
                  ) : busy && entry ? (
                    <div className="progress-block">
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
                      <div className="progress-row">
                        <span className="progress-label">
                          {STATE_LABEL[entry.state]}
                          {entry.state === 'downloading' ? ` · ${entry.percent}%` : ''}
                        </span>
                        <button
                          type="button"
                          className="link-button"
                          onClick={() => onCancel(item.id)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => onInstall(item)}
                    >
                      {canUpdate ? 'Update' : installedEntry ? 'Reinstall' : 'Install'}
                    </button>
                  )}
                </div>

                {entry?.state === 'error' && entry.error ? (
                  <p className="card-error">{entry.error}</p>
                ) : null}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
