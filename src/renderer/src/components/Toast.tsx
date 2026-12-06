import { useEffect } from 'react'
import { X } from 'lucide-react'

export interface ToastMessage {
  id: number
  text: string
  tone: 'info' | 'error'
}

interface ToastProps {
  toast: ToastMessage
  onClose: () => void
}

export function Toast({ toast, onClose }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4500)
    return () => clearTimeout(timer)
  }, [toast.id, onClose])

  return (
    <div className={`toast toast-${toast.tone}`} role="status">
      <span>{toast.text}</span>
      <button type="button" className="toast-close" onClick={onClose} aria-label="Fechar">
        <X size={14} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  )
}
