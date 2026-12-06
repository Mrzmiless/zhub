import type { LucideIcon } from 'lucide-react'
import { ArrowDownToLine, Library, Settings2, Store } from 'lucide-react'

export type TabId = 'catalog' | 'downloads' | 'installed' | 'settings'

interface NavItem {
  id: TabId
  label: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { id: 'catalog', label: 'Loja', icon: Store },
  { id: 'downloads', label: 'Downloads', icon: ArrowDownToLine },
  { id: 'installed', label: 'Instalados', icon: Library },
  { id: 'settings', label: 'Definições', icon: Settings2 }
]

interface SidebarProps {
  tab: TabId
  onTab: (tab: TabId) => void
  activeDownloads: number
  installedCount: number
  appVersion: string
}

export function Sidebar({
  tab,
  onTab,
  activeDownloads,
  installedCount,
  appVersion
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">z</span>
        <div className="brand-text">
          <strong>zhub</strong>
          <span>o teu hub</span>
        </div>
      </div>

      <nav className="nav">
        {NAV_ITEMS.map((item) => {
          const NavIcon = item.icon
          const badge =
            item.id === 'downloads'
              ? activeDownloads
              : item.id === 'installed'
                ? installedCount
                : 0

          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item${tab === item.id ? ' is-active' : ''}`}
              onClick={() => onTab(item.id)}
            >
              <span className="nav-icon" aria-hidden="true">
                <NavIcon size={16} strokeWidth={1.5} />
              </span>
              <span>{item.label}</span>
              {badge > 0 && <span className="nav-badge">{badge}</span>}
            </button>
          )
        })}
      </nav>

      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-chip"
          onClick={() => onTab('settings')}
          title="Preferências e atualizações"
        >
          <span className="sidebar-chip-mark">z</span>
          <span className="sidebar-chip-text">
            <strong>zhub</strong>
            <span>{appVersion ? `v${appVersion}` : 'hub local'}</span>
          </span>
        </button>
        <p className="sidebar-note">Hub local · sem conta</p>
      </div>
    </aside>
  )
}
