import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import type { NotificationItem, NotificationTone } from '@shared/types'
import notificationSoundUrl from '../../../../resources/notification.mp3?url'

const ICONS: Record<NotificationTone, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  error: AlertCircle
}

export function NotificationApp() {
  const [items, setItems] = useState<NotificationItem[]>([])
  const stackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const audio = new Audio(notificationSoundUrl)
    audio.preload = 'auto'
    audio.volume = 0.55

    const playSound = (): void => {
      audio.currentTime = 0
      void audio.play().catch(() => undefined)
    }

    const unsubscribeSound = window.notificationApi.onSound(playSound)
    const unsubscribeState = window.notificationApi.onState(setItems)

    // Subscribe before telling the main process we are ready, otherwise the
    // first state/sound event could be sent into the void.
    window.notificationApi.ready()

    return () => {
      unsubscribeSound()
      unsubscribeState()
      audio.pause()
    }
  }, [])

  useEffect(() => {
    const element = stackRef.current
    if (!element) return

    const report = (): void => {
      const height =
        element.children.length === 0
          ? 0
          : Math.ceil(element.getBoundingClientRect().height)

      window.notificationApi.reportHeight(height)
    }

    const observer = new ResizeObserver(report)
    observer.observe(element)
    report()

    return () => observer.disconnect()
  }, [items.length])

  return (
    <div className="notification-stack" ref={stackRef}>
      {items.map((item) => (
        <NotificationCard key={item.id} item={item} />
      ))}
    </div>
  )
}

function NotificationCard({ item }: { item: NotificationItem }) {
  const Icon = ICONS[item.tone]

  return (
    <article
      className={`notification-card notification-${item.tone}${
        item.exiting ? ' is-exiting' : ''
      }`}
      data-id={item.id}
      role="button"
      tabIndex={-1}
      onClick={() => window.notificationApi.click(item.id)}
      onMouseEnter={() => window.notificationApi.setHover(item.id, true)}
      onMouseLeave={() => window.notificationApi.setHover(item.id, false)}
      onAnimationEnd={() => {
        if (item.exiting) window.notificationApi.exitFinished(item.id)
      }}
    >
      <span className="notification-icon" aria-hidden="true">
        <Icon size={18} strokeWidth={1.7} />
      </span>

      <div className="notification-content">
        <strong>{item.title}</strong>
        <p>{item.body}</p>
      </div>

      <button
        type="button"
        className="notification-close"
        aria-label="Close notification"
        onClick={(event) => {
          event.stopPropagation()
          window.notificationApi.dismiss(item.id)
        }}
      >
        <X size={14} strokeWidth={1.7} aria-hidden="true" />
      </button>
    </article>
  )
}
