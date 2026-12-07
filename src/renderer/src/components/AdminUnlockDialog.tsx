import { useState } from 'react'
import { Lock, ShieldCheck, X } from 'lucide-react'

interface AdminUnlockDialogProps {
  configured: boolean
  busy: boolean
  error: string | null
  onSubmit: (password: string) => void
  onCancel: () => void
}

export function AdminUnlockDialog({
  configured,
  busy,
  error,
  onSubmit,
  onCancel
}: AdminUnlockDialogProps) {
  const [password, setPassword] = useState('')

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onCancel}>
      <div
        className="modal admin-unlock"
        role="dialog"
        aria-modal="true"
        aria-label="Unlock admin"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <span className="modal-icon" aria-hidden="true">
            <ShieldCheck size={17} strokeWidth={1.5} />
          </span>
          <h2>Admin page</h2>
          <button type="button" className="toast-close" onClick={onCancel} aria-label="Close">
            <X size={15} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          {configured ? (
            <p className="muted small">
              Enter the password you set with{' '}
              <code>python app.py --set-admin-password</code>.
            </p>
          ) : (
            <div className="admin-unlock-missing">
              <p className="muted small">
                No admin password set up on this PC yet.
              </p>
              <p className="muted small">
                In the <code>zhub-tools</code> folder, run:
              </p>
              <pre className="admin-command">python app.py --set-admin-password</pre>
              <p className="muted small">
                Then reopen this window with{' '}
                <code>Ctrl + Shift + Alt + A</code>.
              </p>
            </div>
          )}

          <form
            className="admin-unlock-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (configured && password.length > 0 && !busy) onSubmit(password)
            }}
          >
            <label className="admin-field">
              <span>Password</span>
              <div className="admin-input-row">
                <Lock size={14} strokeWidth={1.5} aria-hidden="true" />
                <input
                  autoFocus
                  type="password"
                  value={password}
                  disabled={!configured || busy}
                  placeholder={configured ? 'Your password' : 'Not set up'}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
            </label>

            {error ? <p className="card-error">{error}</p> : null}

            <div className="modal-actions">
              <button type="button" className="button" onClick={onCancel}>
                Cancel
              </button>
              <button
                type="submit"
                className="button button-primary"
                disabled={!configured || busy || password.length === 0}
              >
                {busy ? 'Checking…' : 'Unlock'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
