import type { RouteObject } from 'react-router'
import { titled } from './route-title'
import { AppShell } from '@/components/layout/AppShell'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { NotFoundPage, RouteErrorPage } from '@/features/errors/ErrorScreen'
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
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: '/login', element: <LoginPage />, ...titled('login') },
          { path: '/register', element: <RegisterPage />, ...titled('register') },
          {
            path: '/forgot-password',
            element: <ForgotPasswordPage />,
            ...titled('forgotPassword'),
          },
        ],
      },
      // Token chega por e-mail; funcionam com ou sem sessão.
      { path: '/verify-email', element: <VerifyEmailPage />, ...titled('verifyEmail') },
      { path: '/reset-password', element: <ResetPasswordPage />, ...titled('resetPassword') },
    ],
  },
  {
    // Tudo que não é autenticação exige sessão válida.
    element: <RequireAuth />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, element: <HealthPage />, ...titled('health') },
          { path: 'settings', element: <SettingsPage />, ...titled('settings') },
          { path: 'vault', element: <VaultListPage />, ...titled('vault') },
          { path: 'vault/new', element: <NewEntryPage />, ...titled('newEntry') },
          { path: 'vault/trash', element: <TrashPage />, ...titled('trash') },
          { path: 'vault/:id', element: <EntryDetailPage />, ...titled('entry') },
          { path: 'vault/:id/edit', element: <EditEntryPage />, ...titled('editEntry') },
          {
            path: 'supervision',
            element: <RequireAdmin />,
            children: [
              { index: true, element: <SupervisionPage />, ...titled('supervision') },
              { path: ':userId', element: <SupervisedVaultPage />, ...titled('supervisedVault') },
              {
                path: ':userId/entries/:entryId',
                element: <SupervisedEntryPage />,
                ...titled('supervisedEntry'),
              },
            ],
          },
        ],
      },
    ],
  },
  // Fora do `RequireAuth` de propósito: o endereço inexistente é igual com e sem sessão e não revela
  // o que existe atrás do login.
  { path: '*', element: <NotFoundPage />, errorElement: <RouteErrorPage />, ...titled('notFound') },
]
