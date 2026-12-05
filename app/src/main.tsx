import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import { Overlay } from './components/coach/Overlay.tsx'
import './index.css'

// La misma página sirve a la ventana principal y al overlay: en la app de escritorio se
// distingue por la etiqueta de la ventana y en el navegador por #overlay.
const isOverlay = window.location.hash === '#overlay' || (isTauri() && getCurrentWindow().label === 'overlay')

createRoot(document.getElementById('root')!).render(<StrictMode>{isOverlay ? <Overlay /> : <App />}</StrictMode>)
