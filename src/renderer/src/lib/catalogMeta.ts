import type { LucideIcon } from 'lucide-react'
import { AppWindow, Gamepad2, Package, Wrench } from 'lucide-react'
import type { ItemKind } from '@shared/types'

export const KIND_LABEL: Record<ItemKind, string> = {
  app: 'App',
  game: 'Jogo',
  tool: 'Ferramenta',
  pack: 'Pack'
}

export const KIND_ICON: Record<ItemKind, LucideIcon> = {
  app: AppWindow,
  game: Gamepad2,
  tool: Wrench,
  pack: Package
}

export const KINDS: ItemKind[] = ['app', 'game', 'tool', 'pack']
