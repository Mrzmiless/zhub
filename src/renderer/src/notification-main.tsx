import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { NotificationApp } from './notification/NotificationApp'
import './notification/notification.css'

const container = document.getElementById('root')
if (!container) throw new Error('Root element #root not found.')

createRoot(container).render(
  <StrictMode>
    <NotificationApp />
  </StrictMode>
)
