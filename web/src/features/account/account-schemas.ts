import type { TFunction } from 'i18next'
import { z } from 'zod'
import { MIN_PASSWORD_LENGTH } from '@/features/auth/auth-schemas'

/** Espelha as regras de `POST /auth/change-password`; a confirmação só existe na interface. */
export function changePasswordSchema(t: TFunction) {
  return z
    .object({
      currentPassword: z.string().min(1, t('settings.password.validation.currentRequired')),
      newPassword: z
        .string()
        .min(MIN_PASSWORD_LENGTH, t('auth.validation.passwordMin', { min: MIN_PASSWORD_LENGTH })),
      confirmPassword: z.string(),
    })
    .refine((values) => values.newPassword !== values.currentPassword, {
      path: ['newPassword'],
      message: t('settings.password.validation.sameAsCurrent'),
    })
    .refine((values) => values.newPassword === values.confirmPassword, {
      path: ['confirmPassword'],
      message: t('auth.validation.passwordMismatch'),
    })
}
