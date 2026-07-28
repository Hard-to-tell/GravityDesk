import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BlackHoleWidget } from './views/BlackHoleWidget'
import { LensProofBackgroundView } from './views/LensProofBackgroundView'
import { LensProofView } from './views/LensProofView'
import { SettingsView } from './views/SettingsView'
import { ShaderBaselineView } from './views/ShaderBaselineView'
import { ShelfWidget } from './views/ShelfWidget'
import './styles.css'

const view = new URLSearchParams(window.location.search).get('view')
document.body.dataset.view = view ?? 'settings'
document.title =
  view === 'black-hole'
    ? 'GravityDesk 黑洞'
    : view === 'shelf'
      ? 'GravityDesk 书架'
      : 'GravityDesk 设置'

function RootView() {
  if (view === 'shader-baseline') return <ShaderBaselineView />
  if (view === 'lens-proof') return <LensProofView />
  if (view === 'lens-proof-background') return <LensProofBackgroundView />
  if (view === 'black-hole') return <BlackHoleWidget />
  if (view === 'shelf') return <ShelfWidget />
  return <SettingsView />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootView />
  </StrictMode>
)
