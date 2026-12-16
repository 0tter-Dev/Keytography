import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_ACCENT,
  DEFAULT_DENSITY,
  DEFAULT_THEME_PREFERENCE,
  isAccent,
  isDensity,
  isThemePreference,
  type Accent,
  type ThemePreference,
  type VaultDensity,
} from './appearance'

type Preferences = {
  theme: ThemePreference
  accent: Accent
  /** `null`: o avatar acompanha a cor de destaque. */
  avatarColor: Accent | null
  density: VaultDensity
  /** Atalhos `/` e `n`, que podem ser desligados (WCAG 2.1.4). */
  singleKeyShortcuts: boolean
}

type AppearanceState = Preferences & {
  setTheme: (theme: ThemePreference) => void
  setAccent: (accent: Accent) => void
  setAvatarColor: (avatarColor: Accent | null) => void
  setDensity: (density: VaultDensity) => void
  setSingleKeyShortcuts: (singleKeyShortcuts: boolean) => void
}

/**
 * `localStorage` cuja gravação não lança: se o navegador a recusa (bloqueio, cota), a escolha vale
 * só nesta aba até ela ser recarregada. A leitura não precisa de tratamento: o `persist` já captura
 * o que ela (ou o `JSON.parse` do registro) lançar e fica com o que tem.
 */
const safeStorage: StateStorage = {
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value)
    } catch {
      // Sem onde gravar: nada a fazer, o estado em memória já mudou.
    }
  },
  removeItem: (name) => localStorage.removeItem(name),
}

/** Preferências de interface deste navegador (aparência e atalhos), em localStorage (sem backend). */
export const useAppearanceStore = create<AppearanceState>()(
  persist(
    (set) => ({
      theme: DEFAULT_THEME_PREFERENCE,
      accent: DEFAULT_ACCENT,
      avatarColor: null,
      density: DEFAULT_DENSITY,
      singleKeyShortcuts: true,
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setAvatarColor: (avatarColor) => set({ avatarColor }),
      setDensity: (density) => set({ density }),
      setSingleKeyShortcuts: (singleKeyShortcuts) => set({ singleKeyShortcuts }),
    }),
    {
      name: APPEARANCE_STORAGE_KEY,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ theme, accent, avatarColor, density, singleKeyShortcuts }) => ({
        theme,
        accent,
        avatarColor,
        density,
        singleKeyShortcuts,
      }),
      // Campo a campo: o que for inválido ou faltar no registro não é aplicado.
      merge: (persisted, current) => {
        const stored = (persisted ?? {}) as Partial<Preferences>
        const { avatarColor, singleKeyShortcuts } = stored
        return {
          ...current,
          theme: isThemePreference(stored.theme) ? stored.theme : current.theme,
          accent: isAccent(stored.accent) ? stored.accent : current.accent,
          avatarColor:
            avatarColor === null || isAccent(avatarColor) ? avatarColor : current.avatarColor,
          density: isDensity(stored.density) ? stored.density : current.density,
          singleKeyShortcuts:
            typeof singleKeyShortcuts === 'boolean'
              ? singleKeyShortcuts
              : current.singleKeyShortcuts,
        }
      },
    },
  ),
)
