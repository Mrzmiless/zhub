import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  Hash,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import type {
  CatalogDocument,
  CatalogItem,
  CatalogSnapshot,
  ItemKind
} from '@shared/types'
import { errorMessage, formatBytes } from '../lib/format'

interface AdminPageProps {
  initialCatalog: CatalogSnapshot | null
  onClose: () => void
  onNotify: (text: string, tone?: 'info' | 'error') => void
}

interface EditingItem {
  index: number | null
  item: CatalogItem
}

const KINDS: Array<{ value: ItemKind; label: string }> = [
  { value: 'app', label: 'App' },
  { value: 'game', label: 'Game' },
  { value: 'tool', label: 'Tool' },
  { value: 'pack', label: 'Pack' }
]

export function AdminPage({ initialCatalog, onClose, onNotify }: AdminPageProps) {
  const [version, setVersion] = useState('')
  const [notes, setNotes] = useState('')
  const [minAppVersion, setMinAppVersion] = useState('')
  const [items, setItems] = useState<CatalogItem[]>([])
  const [editing, setEditing] = useState<EditingItem | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [showJson, setShowJson] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const seeded = useRef(false)

  useEffect(() => {
    if (seeded.current || !initialCatalog) return
    seeded.current = true
    applyDocument(initialCatalog)
    // The seed should only run once, with the catalog the app already had.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCatalog])

  function applyDocument(document: CatalogDocument): void {
    setVersion(document.version)
    setNotes(document.notes ?? '')
    setMinAppVersion(document.minAppVersion ?? '')
    setItems(document.items)
    setErrors([])
  }

  function currentDocument(): CatalogDocument {
    return {
      version: version.trim(),
      updatedAt: new Date().toISOString(),
      notes: notes.trim() || undefined,
      minAppVersion: minAppVersion.trim() || undefined,
      items
    }
  }

  function serialize(): string {
    return JSON.stringify({ schemaVersion: 2, ...currentDocument() }, null, 2)
  }

  async function loadCurrent(): Promise<void> {
    setBusy('load')
    try {
      applyDocument(await window.zhub.getCatalog())
      onNotify('Current catalog loaded into the builder.')
    } catch (error) {
      onNotify(errorMessage(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  function newCatalog(): void {
    setVersion(todayVersion(version))
    setNotes('')
    setMinAppVersion('')
    setItems([])
    setEditing(null)
    setErrors([])
    onNotify('New catalog created.')
  }

  async function validate(): Promise<boolean> {
    setBusy('validate')
    try {
      const result = await window.zhub.adminValidateCatalog(currentDocument())
      setErrors(result.errors)
      if (result.ok) {
        onNotify('Catalog looks good.')
      } else {
        onNotify('The catalog has errors. Check the list below.', 'error')
      }
      return result.ok
    } catch (error) {
      onNotify(errorMessage(error), 'error')
      return false
    } finally {
      setBusy(null)
    }
  }

  async function save(): Promise<void> {
    setBusy('save')
    try {
      const content = serialize()
      const result = await window.zhub.adminValidateCatalog(JSON.parse(content))
      if (!result.ok) {
        setErrors(result.errors)
        onNotify('Fix the errors before saving.', 'error')
        return
      }

      const savedPath = await window.zhub.adminSaveCatalog(content)
      if (savedPath) {
        onNotify(`Catalog saved to ${savedPath}.`)
      }
    } catch (error) {
      onNotify(errorMessage(error), 'error')
    } finally {
      setBusy(null)
    }
  }

  async function copy(): Promise<void> {
    try {
      await window.zhub.adminCopyCatalog(serialize())
      onNotify('Catalog JSON copied.')
    } catch (error) {
      onNotify(errorMessage(error), 'error')
    }
  }

  async function importFile(file: File): Promise<void> {
    try {
      const raw = JSON.parse(await file.text()) as unknown
      const result = await window.zhub.adminValidateCatalog(raw)

      if (!result.ok || !result.catalog) {
        setErrors(result.errors.length > 0 ? result.errors : ['Invalid JSON.'])
        onNotify("That file isn't a valid catalog.", 'error')
        return
      }

      applyDocument(result.catalog)
      onNotify(`Imported ${result.catalog.items.length} items.`)
    } catch (error) {
      onNotify(errorMessage(error), 'error')
    }
  }

  function saveItem(item: CatalogItem, index: number | null): void {
    setItems((current) =>
      index === null
        ? [...current, item]
        : current.map((entry, entryIndex) => (entryIndex === index ? item : entry))
    )
    setEditing(null)
    setErrors([])
    onNotify(index === null ? 'Item added.' : 'Item updated.')
  }

  function removeItem(index: number): void {
    setItems((current) => current.filter((_, entryIndex) => entryIndex !== index))
    if (editing?.index === index) setEditing(null)
  }

  function moveItem(index: number, direction: -1 | 1): void {
    const target = index + direction
    if (target < 0 || target >= items.length) return

    setItems((current) => {
      const next = [...current]
      const [entry] = next.splice(index, 1)
      next.splice(target, 0, entry)
      return next
    })
  }

  const documentJson = useMemo(serialize, [version, notes, minAppVersion, items])

  return (
    <div className="page admin-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Admin · hidden page</p>
          <h1>Catalog builder</h1>
          <p className="muted">
            Create items, hash files with SHA-256 and export the JSON to publish with{' '}
            <code>app.py --publish-catalog</code>.
          </p>
        </div>
        <div className="admin-header-actions">
          <button type="button" className="button button-small" onClick={onClose}>
            <ShieldCheck size={13} strokeWidth={1.5} aria-hidden="true" />
            Lock admin
          </button>
        </div>
      </header>

      <div className="admin-toolbar">
        <button type="button" className="button" disabled={busy !== null} onClick={() => void loadCurrent()}>
          <Download size={14} strokeWidth={1.5} aria-hidden="true" />
          Current catalog
        </button>
        <button type="button" className="button" onClick={newCatalog}>
          <FileJson size={14} strokeWidth={1.5} aria-hidden="true" />
          New
        </button>
        <button
          type="button"
          className="button"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={14} strokeWidth={1.5} aria-hidden="true" />
          Import JSON
        </button>
        <button type="button" className="button" onClick={() => void copy()}>
          <Copy size={14} strokeWidth={1.5} aria-hidden="true" />
          Copy JSON
        </button>
        <button
          type="button"
          className="button"
          onClick={() => setShowJson((current) => !current)}
        >
          <FileJson size={14} strokeWidth={1.5} aria-hidden="true" />
          {showJson ? 'Hide JSON' : 'Show JSON'}
        </button>

        <span className="admin-spacer" />

        <button
          type="button"
          className="button"
          disabled={busy !== null}
          onClick={() => void validate()}
        >
          <CheckCircle2 size={14} strokeWidth={1.5} aria-hidden="true" />
          {busy === 'validate' ? 'Checking…' : 'Validate'}
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={busy !== null}
          onClick={() => void save()}
        >
          <Save size={14} strokeWidth={1.5} aria-hidden="true" />
          {busy === 'save' ? 'Saving…' : 'Save JSON'}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void importFile(file)
          }}
        />
      </div>

      {errors.length > 0 ? (
        <div className="admin-errors" role="alert">
          <div className="admin-errors-head">
            <AlertTriangle size={15} strokeWidth={1.5} aria-hidden="true" />
            <strong>{errors.length} error(s) to fix</strong>
            <button
              type="button"
              className="toast-close"
              aria-label="Dismiss errors"
              onClick={() => setErrors([])}
            >
              <X size={14} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
          <ul>
            {errors.map((error, index) => (
              <li key={`${index}-${error}`}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {editing ? (
        <ItemEditor
          key={editing.index === null ? 'new' : `item-${editing.index}`}
          item={editing.item}
          index={editing.index}
          onCancel={() => setEditing(null)}
          onNotify={onNotify}
          onSave={(item) => saveItem(item, editing.index)}
        />
      ) : null}

      <div className="admin-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>List metadata</h2>
            <button
              type="button"
              className="button button-small"
              onClick={() => setVersion(todayVersion(version))}
            >
              Generate version
            </button>
          </div>

          <label className="admin-field">
            <span>List version</span>
            <input
              value={version}
              placeholder="2026.12.07.1"
              onChange={(event) => setVersion(event.target.value)}
            />
            <small>Must be higher than the published version.</small>
          </label>

          <label className="admin-field">
            <span>Minimum app version</span>
            <input
              value={minAppVersion}
              placeholder="0.2.0 (optional)"
              onChange={(event) => setMinAppVersion(event.target.value)}
            />
            <small>Blocks the list on older apps.</small>
          </label>

          <label className="admin-field">
            <span>Update notes</span>
            <textarea
              rows={5}
              value={notes}
              placeholder="What's new in this list version…"
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>

          <div className="admin-summary">
            <span className="badge">{items.length} items</span>
            <span className="badge">schema 2</span>
            <span className="muted small">updatedAt gets filled in when you save.</span>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Catalog items</h2>
            <button
              type="button"
              className="button button-small button-primary"
              onClick={() => setEditing({ index: null, item: emptyItem() })}
            >
              <Plus size={12} strokeWidth={1.5} aria-hidden="true" />
              Add item
            </button>
          </div>

          {items.length === 0 ? (
            <div className="empty-state admin-empty">
              <span className="empty-icon" aria-hidden="true">
                <FileJson size={22} strokeWidth={1.5} />
              </span>
              <h2>The list is empty</h2>
              <p className="muted small">
                Add your first item or import an existing catalog.
              </p>
            </div>
          ) : (
            <div className="admin-item-list">
              {items.map((item, index) => (
                <article className="admin-item" key={`${item.id}-${index}`}>
                  <div className="admin-item-main">
                    <div className="admin-item-title">
                      <strong>{item.name}</strong>
                      <span className="badge">{item.kind}</span>
                      <span className="badge">{item.install.type}</span>
                    </div>
                    <p className="muted small">
                      <code>{item.id}</code> · v{item.version}
                      {item.author ? ` · ${item.author}` : ''}
                    </p>
                    {item.tags.length > 0 ? (
                      <div className="admin-tags">
                        {item.tags.map((tag) => (
                          <span className="badge" key={tag}>
                            #{tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="admin-item-actions">
                    <button
                      type="button"
                      className="button button-small"
                      disabled={index === 0}
                      aria-label="Move up"
                      onClick={() => moveItem(index, -1)}
                    >
                      <ArrowUp size={12} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="button button-small"
                      disabled={index === items.length - 1}
                      aria-label="Move down"
                      onClick={() => moveItem(index, 1)}
                    >
                      <ArrowDown size={12} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="button button-small"
                      onClick={() => setEditing({ index, item: cloneItem(item) })}
                    >
                      <Pencil size={12} strokeWidth={1.5} aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      className="button button-small button-danger"
                      onClick={() => removeItem(index)}
                    >
                      <Trash2 size={12} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {showJson ? (
        <section className="panel admin-json-panel">
          <div className="panel-head">
            <h2>Final JSON</h2>
            <span className="muted small">Preview</span>
          </div>
          <pre className="admin-json">{documentJson}</pre>
        </section>
      ) : null}

      <section className="panel admin-help">
        <div className="panel-head">
          <h2>How to publish</h2>
        </div>
        <ol className="admin-steps">
          <li>Fill in the metadata, add your items and hit <strong>Validate</strong>.</li>
          <li>
            Click <strong>Save JSON</strong> and choose where to put the file.
          </li>
          <li>
            Publish with <code>python app.py --publish-catalog --file &lt;path&gt;</code>.
          </li>
          <li>
            Open the wiki with <code>python app.py --wiki</code> to see every example.
          </li>
        </ol>
      </section>
    </div>
  )
}

interface ItemEditorProps {
  item: CatalogItem
  index: number | null
  onSave: (item: CatalogItem) => void
  onCancel: () => void
  onNotify: (text: string, tone?: 'info' | 'error') => void
}

function ItemEditor({ item, index, onSave, onCancel, onNotify }: ItemEditorProps) {
  const [draft, setDraft] = useState<CatalogItem>(() => cloneItem(item))
  const [tags, setTags] = useState(item.tags.join(', '))
  const [installArgs, setInstallArgs] = useState((item.install.args ?? []).join('\n'))
  const [launchArgs, setLaunchArgs] = useState((item.launch?.args ?? []).join('\n'))
  const [hasLaunch, setHasLaunch] = useState(Boolean(item.launch))
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  function setField<K extends keyof CatalogItem>(key: K, value: CatalogItem[K]): void {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function setArtifact(patch: Partial<CatalogItem['artifact']>): void {
    setDraft((current) => ({
      ...current,
      artifact: { ...current.artifact, ...patch }
    }))
  }

  function setInstall(patch: Partial<CatalogItem['install']>): void {
    setDraft((current) => ({
      ...current,
      install: { ...current.install, ...patch }
    }))
  }

  function setLaunch(patch: Partial<NonNullable<CatalogItem['launch']>>): void {
    setDraft((current) => ({
      ...current,
      launch: {
        executable: current.launch?.executable ?? '',
        args: current.launch?.args,
        ...patch
      }
    }))
  }

  async function calculateHash(): Promise<void> {
    try {
      const result = await window.zhub.adminHashFile()
      if (!result) return

      setDraft((current) => ({
        ...current,
        sizeBytes: current.sizeBytes ?? result.sizeBytes,
        artifact: {
          ...current.artifact,
          fileName: current.artifact.fileName || result.fileName,
          sha256: result.sha256
        }
      }))
      onNotify(`SHA-256 calculated (${formatBytes(result.sizeBytes)}).`)
    } catch (error) {
      onNotify(errorMessage(error), 'error')
    }
  }

  function fillFileNameFromUrl(): void {
    try {
      const url = new URL(draft.artifact.url)
      const fileName = decodeURIComponent(url.pathname.split('/').pop() ?? '')
      if (fileName) setArtifact({ fileName })
    } catch {
      setErrors(["That artifact URL isn't valid yet."])
    }
  }

  async function submit(): Promise<void> {
    if (busy) return
    setBusy(true)
    setErrors([])

    const installType = draft.install.type
    const candidate: CatalogItem = {
      ...draft,
      id: draft.id.trim(),
      name: draft.name.trim(),
      description: draft.description.trim(),
      version: draft.version.trim(),
      author: draft.author?.trim() || undefined,
      tags: tags
        .split(',')
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
      artifact: {
        url: draft.artifact.url.trim(),
        fileName: draft.artifact.fileName.trim(),
        sha256: draft.artifact.sha256?.trim() || undefined
      },
      install: {
        type: installType,
        shell: installType === 'script' ? draft.install.shell : undefined,
        args:
          installType === 'script'
            ? splitLines(installArgs)
            : undefined
      },
      launch: hasLaunch
        ? {
            executable: draft.launch?.executable.trim() ?? '',
            args: splitLines(launchArgs)
          }
        : undefined
    }

    try {
      const result = await window.zhub.adminValidateCatalog({
        version: '0',
        items: [candidate]
      })
      const normalized = result.catalog?.items[0]

      if (!result.ok || !normalized) {
        setErrors(result.errors.length > 0 ? result.errors : ['Invalid item.'])
        return
      }

      onSave(normalized)
    } catch (error) {
      onNotify(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel admin-editor">
      <div className="panel-head">
        <h2>{index === null ? 'New item' : 'Edit item'}</h2>
        <button type="button" className="toast-close" onClick={onCancel} aria-label="Close">
          <X size={15} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {errors.length > 0 ? (
        <div className="admin-errors compact" role="alert">
          <ul>
            {errors.map((error, errorIndex) => (
              <li key={`${errorIndex}-${error}`}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="admin-form">
        <label className="admin-field">
          <span>ID</span>
          <input
            value={draft.id}
            placeholder="my-game"
            onChange={(event) => setField('id', event.target.value)}
          />
          <small>Lowercase letters, numbers, dot, hyphen or underscore.</small>
        </label>

        <label className="admin-field">
          <span>Name</span>
          <input
            value={draft.name}
            placeholder="My Game"
            onChange={(event) => setField('name', event.target.value)}
          />
        </label>

        <label className="admin-field admin-field-wide">
          <span>Description</span>
          <textarea
            rows={3}
            value={draft.description}
            placeholder="Short description for the store card."
            onChange={(event) => setField('description', event.target.value)}
          />
        </label>

        <label className="admin-field">
          <span>Item version</span>
          <input
            value={draft.version}
            placeholder="1.0.0"
            onChange={(event) => setField('version', event.target.value)}
          />
        </label>

        <label className="admin-field">
          <span>Kind</span>
          <select
            value={draft.kind}
            onChange={(event) => setField('kind', event.target.value as ItemKind)}
          >
            {KINDS.map((kind) => (
              <option key={kind.value} value={kind.value}>
                {kind.label}
              </option>
            ))}
          </select>
        </label>

        <label className="admin-field">
          <span>Author</span>
          <input
            value={draft.author ?? ''}
            placeholder="optional"
            onChange={(event) => setField('author', event.target.value || undefined)}
          />
        </label>

        <label className="admin-field">
          <span>Tags</span>
          <input
            value={tags}
            placeholder="games, beta"
            onChange={(event) => setTags(event.target.value)}
          />
          <small>Comma-separated. Max 8.</small>
        </label>

        <label className="admin-field">
          <span>Size (bytes)</span>
          <input
            type="number"
            min={1}
            value={draft.sizeBytes ?? ''}
            placeholder="optional"
            onChange={(event) =>
              setField(
                'sizeBytes',
                event.target.value === '' ? undefined : Number(event.target.value)
              )
            }
          />
        </label>

        <div className="admin-field admin-field-wide admin-divider">
          <strong>Artifact</strong>
          <small>The file the app will download.</small>
        </div>

        <label className="admin-field admin-field-wide">
          <span>URL (HTTPS)</span>
          <input
            value={draft.artifact.url}
            placeholder="https://example.com/my-game-1.0.0.zip"
            onChange={(event) => setArtifact({ url: event.target.value })}
          />
        </label>

        <label className="admin-field">
          <span>File name</span>
          <div className="admin-input-row">
            <input
              value={draft.artifact.fileName}
              placeholder="my-game-1.0.0.zip"
              onChange={(event) => setArtifact({ fileName: event.target.value })}
            />
            <button type="button" className="button button-small" onClick={fillFileNameFromUrl}>
              From URL
            </button>
          </div>
        </label>

        <label className="admin-field">
          <span>SHA-256</span>
          <div className="admin-input-row">
            <input
              value={draft.artifact.sha256 ?? ''}
              placeholder="64 hex characters"
              onChange={(event) => setArtifact({ sha256: event.target.value || undefined })}
            />
            <button type="button" className="button button-small" onClick={() => void calculateHash()}>
              <Hash size={12} strokeWidth={1.5} aria-hidden="true" />
              File
            </button>
          </div>
          <small>Required for archives and scripts.</small>
        </label>

        <div className="admin-field admin-field-wide admin-divider">
          <strong>Install</strong>
          <small>What happens to the artifact after the download.</small>
        </div>

        <label className="admin-field">
          <span>Install type</span>
          <select
            value={draft.install.type}
            onChange={(event) =>
              setInstall({
                type: event.target.value as CatalogItem['install']['type'],
                shell: undefined,
                args: undefined
              })
            }
          >
            <option value="download">Plain download</option>
            <option value="archive">Archive (.zip)</option>
            <option value="script">Script</option>
          </select>
        </label>

        {draft.install.type === 'script' ? (
          <label className="admin-field">
            <span>Shell</span>
            <select
              value={draft.install.shell ?? ''}
              onChange={(event) =>
                setInstall({
                  shell: (event.target.value || undefined) as
                    | CatalogItem['install']['shell']
                    | undefined
                })
              }
            >
              <option value="">Auto from extension</option>
              <option value="powershell">PowerShell (.ps1)</option>
              <option value="cmd">CMD (.cmd / .bat)</option>
            </select>
          </label>
        ) : null}

        {draft.install.type === 'script' ? (
          <label className="admin-field admin-field-wide">
            <span>Script arguments</span>
            <textarea
              rows={3}
              value={installArgs}
              placeholder="One argument per line"
              onChange={(event) => setInstallArgs(event.target.value)}
            />
          </label>
        ) : null}

        <div className="admin-field admin-field-wide admin-divider">
          <strong>Launch</strong>
          <small>Optional. Without an executable, the app opens the item folder.</small>
        </div>

        <label className="admin-field admin-checkbox admin-field-wide">
          <input
            type="checkbox"
            checked={hasLaunch}
            onChange={(event) => {
              setHasLaunch(event.target.checked)
              if (event.target.checked && !draft.launch) {
                setDraft((current) => ({
                  ...current,
                  launch: { executable: '', args: [] }
                }))
              }
            }}
          />
          <span>Set a launch executable</span>
        </label>

        {hasLaunch ? (
          <>
            <label className="admin-field">
              <span>Executable</span>
              <input
                value={draft.launch?.executable ?? ''}
                placeholder="MyGame.exe"
                onChange={(event) => setLaunch({ executable: event.target.value })}
              />
              <small>Path relative to the item folder.</small>
            </label>

            <label className="admin-field">
              <span>Launch arguments</span>
              <textarea
                rows={2}
                value={launchArgs}
                placeholder="One argument per line"
                onChange={(event) => setLaunchArgs(event.target.value)}
              />
            </label>
          </>
        ) : null}
      </div>

      <div className="panel-actions admin-editor-actions">
        <button type="button" className="button" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={busy}
          onClick={() => void submit()}
        >
          <Save size={14} strokeWidth={1.5} aria-hidden="true" />
          {busy ? 'Checking…' : index === null ? 'Add item' : 'Save item'}
        </button>
      </div>
    </section>
  )
}

function cloneItem(item: CatalogItem): CatalogItem {
  return {
    ...item,
    tags: [...item.tags],
    artifact: { ...item.artifact },
    install: {
      ...item.install,
      args: item.install.args ? [...item.install.args] : undefined
    },
    launch: item.launch
      ? {
          ...item.launch,
          args: item.launch.args ? [...item.launch.args] : undefined
        }
      : undefined
  }
}

function emptyItem(): CatalogItem {
  return {
    id: '',
    name: '',
    description: '',
    version: '1.0.0',
    kind: 'app',
    tags: [],
    artifact: { url: '', fileName: '' },
    install: { type: 'download' },
    launch: undefined
  }
}

function splitLines(value: string): string[] | undefined {
  const args = value
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean)

  return args.length > 0 ? args : undefined
}

function todayVersion(current: string): string {
  const now = new Date()
  const date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(
    now.getDate()
  ).padStart(2, '0')}`

  let revision = 1
  if (current.startsWith(`${date}.`)) {
    const parsed = Number(current.slice(date.length + 1))
    if (Number.isFinite(parsed) && parsed > 0) revision = parsed + 1
  }

  return `${date}.${revision}`
}
