/** Lista de escolha com o rótulo acima. Agnóstico de domínio. */
export function SelectField<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: Value
  options: ReadonlyArray<{ value: Value; label: string }>
  onChange: (value: Value) => void
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <select
        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
        value={value}
        onChange={(event) => {
          const chosen = options.find((option) => option.value === event.target.value)
          if (chosen) {
            onChange(chosen.value)
          }
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}
