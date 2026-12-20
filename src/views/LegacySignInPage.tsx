import { Navigate } from '@tanstack/react-router'

// Older links and bookmarks; sign-in lives under /auth.
export function SignIn() {
  return <Navigate to='/auth/$path' params={{ path: 'sign-in' }} replace />
}
