import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.tsx'
import './index.css'
import { AuthProvider } from './contexts/AuthContext'
import { DatabaseProvider } from './contexts/DatabaseContext'

// The Express backend is the confidential OAuth client (Regular Web App): it
// runs the code exchange and owns the session cookie. The browser holds no
// Auth0 tokens, so there is no Auth0Provider here — identity is read from the
// backend session via AuthContext, and org_id rides in the server-side session.

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DatabaseProvider>
          <App />
        </DatabaseProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>
)
