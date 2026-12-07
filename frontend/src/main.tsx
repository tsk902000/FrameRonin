// First import: settings saved under the old app name move to their new keys before any module reads them.
import { migrateLegacyIndexedDb } from './lib/legacyStorage'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { LanguageProvider } from './i18n/context'
import './index.css'
import App from './App.tsx'

// Saved databases (image history, archives, projects) are copied to their new names while the app starts.
migrateLegacyIndexedDb()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </StrictMode>,
)
