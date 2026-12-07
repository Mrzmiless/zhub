import type { LucideIcon } from 'lucide-react'
import {
  ArrowDownToLine,
  Library,
  Settings2,
  ShieldCheck,
  Store
} from 'lucide-react'

export type TabId = 'catalog' | 'downloads' | 'installed' | 'settings' | 'admin'

interface NavItem {
  id: TabId
  label: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { id: 'catalog', label: 'Store', icon: Store },
  { id: 'downloads', label: 'Downloads', icon: ArrowDownToLine },
  { id: 'installed', label: 'Installed', icon: Library },
  { id: 'settings', label: 'Settings', icon: Settings2 }
]

const ADMIN_NAV_ITEM: NavItem = { id: 'admin', label: 'Admin', icon: ShieldCheck }

export const TAB_LABELS = Object.fromEntries(
  [...NAV_ITEMS, ADMIN_NAV_ITEM].map((item) => [item.id, item.label])
) as Record<TabId, string>

interface SidebarProps {
  tab: TabId
  onTab: (tab: TabId) => void
  activeDownloads: number
  installedCount: number
  appVersion: string
  showAdmin: boolean
}

export function Sidebar({
  tab,
  onTab,
  activeDownloads,
  installedCount,
  appVersion,
  showAdmin
}: SidebarProps) {
  const items = showAdmin ? [...NAV_ITEMS, ADMIN_NAV_ITEM] : NAV_ITEMS

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">Z</span>
        <div className="brand-text">
          <strong>ZHUB</strong>
          <span>your hub</span>
        </div>
      </div>

      <nav className="nav">
        {items.map((item) => {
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
          title="Preferences and updates"
        >
          <span className="sidebar-chip-mark">Z</span>
          <span className="sidebar-chip-text">
            <strong>ZHUB</strong>
            <span>{appVersion ? `v${appVersion}` : 'local hub'}</span>
          </span>
        </button>
        <p className="sidebar-note">Local hub · no account</p>
      </div>
    </aside>
  )
}
