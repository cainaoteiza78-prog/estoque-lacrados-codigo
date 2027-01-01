import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { RepoProvider } from './data/repo'
import { ScannerProvider } from './lib/scanner'
import './index.css'

function Carregando() {
  return (
    <div className="grid min-h-dvh place-items-center bg-surface">
      <img src="./logo.svg" alt="Marca Demo" width={48} height={48} className="size-12 animate-pulse" />
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RepoProvider loading={<Carregando />}>
      <ScannerProvider>
        <App />
      </ScannerProvider>
    </RepoProvider>
  </StrictMode>,
)
