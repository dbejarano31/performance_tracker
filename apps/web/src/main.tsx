import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { createSupabaseBackend, nativeBridge } from './lib/backend'
import { createFixtureBackend } from './lib/fixtures'
import './styles.css'
import './athlete.css'
import './glass.css'

const mode = import.meta.env.VITE_DATA_MODE ?? 'fixtures'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const root = createRoot(document.getElementById('root')!)
if (mode !== 'fixtures' && (mode !== 'supabase' || !url || !key)) {
  root.render(<main className="state"><h1>Workspace configuration needed</h1><p>Configure a backend and public browser key, or explicitly select the synthetic preview.</p></main>)
} else {
  root.render(<App redesignPreview={mode === 'fixtures' && import.meta.env.VITE_UI_PREVIEW === 'athlete'} backend={mode === 'supabase' ? createSupabaseBackend(url, key) : createFixtureBackend()}/> )
}
if (!nativeBridge()) registerSW({ immediate: true })
