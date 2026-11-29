import { createFileRoute } from '@tanstack/react-router'
import { SignIn } from '../views/LegacySignUpPage'

export const Route = createFileRoute('/sign-up/$')({ component: SignIn })
