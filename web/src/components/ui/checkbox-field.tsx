import type { ComponentProps } from 'react'

/** Caixa de marcação com o rótulo clicável ao lado. Agnóstico de domínio. */
export function CheckboxField({
  label,
  ...props
}: Omit<ComponentProps<'input'>, 'type' | 'className'> & { label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 shrink-0 accent-primary" {...props} />
      {label}
    </label>
  )
}
