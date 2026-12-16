import type { EntryListItem } from '@/features/vault/vault-api'

/** Sem acentos e sem diferença entre maiúsculas e minúsculas. */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** As entradas cujo título ou login contém o texto, na ordem recebida. */
export function filterEntries(entries: EntryListItem[], term: string): EntryListItem[] {
  const wanted = fold(term.trim())
  if (wanted === '') {
    return entries
  }
  return entries.filter(
    (entry) => fold(entry.title).includes(wanted) || fold(entry.login ?? '').includes(wanted),
  )
}
