import { useQuery } from '@tanstack/react-query'
import { getUserEntry, listUserEntries } from './supervision-api'

/**
 * Chaves próprias, com o usuário supervisionado: nunca se misturam com as do cofre próprio. Dado de
 * terceiro (até a lista) vive só enquanto está na tela (`gcTime: 0`) e é sempre buscado na hora.
 */
export const supervisionKeys = {
  entries: (userId: string) => ['supervision', userId, 'entries'] as const,
  entry: (userId: string, id: string) => ['supervision', userId, 'entry', id] as const,
}

export function useUserEntries(userId: string) {
  return useQuery({
    queryKey: supervisionKeys.entries(userId),
    queryFn: () => listUserEntries(userId),
    gcTime: 0,
    staleTime: 0,
  })
}

export function useUserEntry(userId: string, id: string) {
  return useQuery({
    queryKey: supervisionKeys.entry(userId, id),
    queryFn: () => getUserEntry(userId, id),
    gcTime: 0,
    staleTime: 0,
  })
}
