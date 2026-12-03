import { createFileRoute } from '@tanstack/react-router'
import { SignIn } from '../views/LegacySignInPage'

export const Route = createFileRoute('/sign-in/$')({ component: SignIn })
