import { User } from 'lucide-react'
import { initialsOf } from './initials'
import { useAppearanceStore } from './theme-store'

/**
 * Avatar gerado a partir do login. Decorativo: o login aparece ao lado, em texto. A cor escolhida
 * entra por `data-avatar-color`, que redefine os tokens de destaque só neste elemento
 * (ver `styles/index.css`); sem ela, o avatar herda o destaque atual.
 */
export function UserAvatar({ login }: { login: string }) {
  const color = useAppearanceStore((state) => state.avatarColor)

  return (
    <span
      aria-hidden="true"
      data-slot="avatar"
      data-avatar-color={color ?? undefined}
      className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-xs font-semibold text-primary-foreground"
    >
      {initialsOf(login) || <User className="size-4" />}
    </span>
  )
}
