import { createRootRoute } from '@tanstack/react-router'
import '@/styles/globals.css'
import '@fontsource-variable/lora'
import '@fontsource-variable/dm-sans'
import { RootComponent, RootDocument } from '../views/RootLayout'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'UTF-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1.0' },
      { name: 'theme-color', content: '#294839' },
      {
        name: 'description',
        content: 'Save recipes from your favourite websites and cookbooks.'
      },
      { title: 'Recipe Saver' }
    ],
    links: [
      { rel: 'manifest', href: '/manifest.json' },
      { rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32 48x48' },
      { rel: 'icon', href: '/logo.svg', type: 'image/svg+xml', sizes: 'any' },
      {
        rel: 'apple-touch-icon',
        href: '/apple-touch-icon.png',
        sizes: '180x180'
      }
    ]
  }),
  component: RootComponent,
  shellComponent: RootDocument,
  notFoundComponent: () => (
    <div className='page-heading'>
      <h1>A missing page.</h1>
      <p>
        This page could not be found. <a href='/'>Return to your recipes</a>.
      </p>
    </div>
  )
})
