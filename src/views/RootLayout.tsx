import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider
} from '@tanstack/react-query'
import { HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import { createTRPCClient, httpBatchLink, TRPCClientError } from '@trpc/client'
import type { AppRouter } from '@/server/router'
import { TRPCProvider } from '@/lib/trpc'
import Topbar from '@/components/shared/Topbar'
import RecipeBook from '@/components/RecipeBook'
import { OpeningBook } from '@/components/auth'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { authClient } from '@/lib/auth-client'
import { clearPendingSignIn } from '@/lib/pending-sign-in'

const BetterAuthUserMenu = lazy(() =>
  import('@/components/BetterAuthUserMenu').then(({ BetterAuthUserMenu }) => ({
    default: BetterAuthUserMenu
  }))
)

export function RootComponent() {
  useEffect(() => {
    // The app ships no service worker; remove any stale registration so cached
    // pages cannot mask a release.
    if ('serviceWorker' in navigator)
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          registrations.forEach((registration) => registration.unregister())
        )
  }, [])
  const { data: session, isPending } = authClient.useSession()
  useEffect(() => {
    if (session) clearPendingSignIn()
  }, [session])
  if (isPending) return <OpeningBook />
  return (
    // A fresh provider per identity isolates cached household data without
    // cancelling the new identity's active queries during its first render.
    <SessionApp
      key={session?.user.id ?? 'signed-out'}
      account={
        session ? (
          // Loaded only once signed in, keeping the auth UI off other pages.
          <Suspense fallback={<span className='account-placeholder' />}>
            <BetterAuthUserMenu />
          </Suspense>
        ) : null
      }
    />
  )
}

const isUnauthorized = (error: unknown) =>
  error instanceof TRPCClientError &&
  (error.data as { code?: string } | undefined)?.code === 'UNAUTHORIZED'

// The server refuses a session whose address has left AUTH_ALLOWED_EMAILS,
// though Better Auth still reports it as signed in. Sign it out so the cookie,
// the server and the session store agree; the signed-out shell then returns
// to sign-in, which refuses the address.
function signOutWhenRefused() {
  let signingOut = false
  return (error: unknown) => {
    if (signingOut || !isUnauthorized(error)) return
    signingOut = true
    void authClient
      .signOut()
      .catch(() => undefined)
      .finally(() => {
        signingOut = false
      })
  }
}

function SessionApp({ account }: { account: ReactNode }) {
  const [queryClient] = useState(() => {
    const onError = signOutWhenRefused()
    return new QueryClient({
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
      defaultOptions: {
        queries: {
          retry: (failures, error) => !isUnauthorized(error) && failures < 1
        }
      }
    })
  })
  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      links: [httpBatchLink({ url: '/api/trpc' })]
    })
  )
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <ThemeProvider attribute='class' defaultTheme='system' enableSystem>
          <a className='skip-link' href='#main-content'>
            Skip to content
          </a>
          <Topbar account={account} />
          <main className='site-main' id='main-content'>
            <RecipeBook>
              <Outlet />
            </RecipeBook>
          </main>
          <footer className='site-footer'>
            A home for the recipes you come back to.
          </footer>
          <Toaster />
        </ThemeProvider>
      </TRPCProvider>
    </QueryClientProvider>
  )
}

export function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang='en' suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
