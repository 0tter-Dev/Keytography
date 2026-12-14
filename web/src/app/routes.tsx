import type { RouteObject } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { GuestOnly, RequireAdmin, RequireAuth } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { SettingsPage } from '@/features/account/SettingsPage'
import { HealthPage } from '@/features/health/HealthPage'
import { SupervisedEntryPage } from '@/features/supervision/SupervisedEntryPage'
import { SupervisedVaultPage } from '@/features/supervision/SupervisedVaultPage'
import { SupervisionPage } from '@/features/supervision/SupervisionPage'
import { EditEntryPage } from '@/features/vault/EditEntryPage'
import { EntryDetailPage } from '@/features/vault/EntryDetailPage'
import { NewEntryPage } from '@/features/vault/NewEntryPage'
import { TrashPage } from '@/features/vault/TrashPage'
import { VaultListPage } from '@/features/vault/VaultListPage'

/** Árvore de rotas; separada do roteador para os testes poderem renderizá-la em memória. */
export const routes: RouteObject[] = [
  {
    element: <AuthLayout />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      // Token chega por e-mail; funcionam com ou sem sessão.
      { path: '/verify-email', element: <VerifyEmailPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
    ],
  },
  {
    // Tudo que não é autenticação exige sessão válida.
    element: <RequireAuth />,
    children: [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, element: <HealthPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'vault', element: <VaultListPage /> },
          { path: 'vault/new', element: <NewEntryPage /> },
          { path: 'vault/trash', element: <TrashPage /> },
          { path: 'vault/:id', element: <EntryDetailPage /> },
          { path: 'vault/:id/edit', element: <EditEntryPage /> },
          {
            path: 'supervision',
            element: <RequireAdmin />,
            children: [
              { index: true, element: <SupervisionPage /> },
              { path: ':userId', element: <SupervisedVaultPage /> },
              { path: ':userId/entries/:entryId', element: <SupervisedEntryPage /> },
            ],
          },
        ],
      },
    ],
  },
]
