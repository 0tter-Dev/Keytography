import { useState, type ComponentProps, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { RevealButton } from './RevealButton'
import { useReveal } from './use-reveal'

/**
 * Campo de senha do formulário de entrada, com mostrar/ocultar (que se oculta sozinho). Usa
 * `autoComplete="new-password"`: é o valor que os navegadores respeitam para NÃO preencher nem
 * oferecer salvar credenciais (`off` é ignorado em campos de senha) — a senha de uma entrada não é
 * uma credencial do próprio Keytography.
 */
export function PasswordInput({
  hideToken = 0,
  children,
  ...props
}: Omit<ComponentProps<typeof Input>, 'type' | 'autoComplete'> & {
  /** Mudar o valor oculta o campo (ex.: ao aplicar uma senha gerada, mesmo que estivesse revelado). */
  hideToken?: number
  /** Ações ao lado do campo, depois do botão de mostrar. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { revealed, toggle, hide } = useReveal()
  const [seenToken, setSeenToken] = useState(hideToken)
  // Ajuste durante a renderização (e não num efeito): o valor novo nunca é pintado revelado.
  if (seenToken !== hideToken) {
    setSeenToken(hideToken)
    hide()
  }

  return (
    <div className="flex items-center gap-2">
      <Input
        {...props}
        type={revealed ? 'text' : 'password'}
        autoComplete="new-password"
        spellCheck={false}
        autoCapitalize="off"
      />
      <RevealButton
        label={t('vault.form.fields.password').toLowerCase()}
        revealed={revealed}
        onToggle={toggle}
      />
      {children}
    </div>
  )
}
