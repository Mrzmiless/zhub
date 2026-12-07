import { useEffect, useState } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'

interface TitleBarProps {
  /** Current app section, shown in the center. */
  section: string
}

export function TitleBar({ section }: TitleBarProps) {
  const isMac = window.zhub.platform === 'darwin'
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (isMac) return

    let disposed = false

    void window.zhub.isWindowMaximized().then((value) => {
      if (!disposed) setMaximized(value)
    })

    const unsubscribe = window.zhub.onWindowMaximizedChange((value) => {
      setMaximized(value)
    })

    return () => {
      disposed = true
      unsubscribe()
    }
  }, [isMac])

  return (
    <header className={`titlebar${isMac ? ' titlebar-mac' : ''}`}>
      <div className="titlebar-brand">
        <span className="titlebar-mark" aria-hidden="true">
          Z
        </span>
        <span className="titlebar-name">ZHUB</span>
      </div>

      <span className="titlebar-section">{section}</span>

      {!isMac ? (
        <div className="titlebar-controls">
          <button
            type="button"
            className="window-control"
            onClick={() => void window.zhub.minimizeWindow()}
            title="Minimize"
            aria-label="Minimize"
          >
            <Minus size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="window-control"
            onClick={() => void window.zhub.toggleMaximizeWindow()}
            title={maximized ? 'Restore' : 'Maximize'}
            aria-label={maximized ? 'Restore' : 'Maximize'}
          >
            {maximized ? (
              <Copy size={13} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Square size={13} strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="window-control window-control-close"
            onClick={() => void window.zhub.closeWindow()}
            title="Close"
            aria-label="Close"
          >
            <X size={15} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </header>
  )
}
