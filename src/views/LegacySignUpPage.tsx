import { Navigate } from '@tanstack/react-router'

// Recipe Saver is invite-only, so there is no sign-up form.
export function SignIn() {
  return <Navigate to='/auth/$path' params={{ path: 'sign-in' }} replace />
}
