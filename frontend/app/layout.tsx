import type { Metadata } from 'next'
import './globals.css'
import { LiveDataProvider } from '@/lib/LiveDataContext'
import 'leaflet/dist/leaflet.css'
import BackendGate from '@/components/BackendGate'
import { THEME_KEY } from '@/lib/themeKey'
import { GATE_KEY } from '@/lib/gateKey'

export const metadata: Metadata = {
  title: 'MyLandslide — Intelligent Landslide Monitoring System',
  description: 'AI-Assisted Real-Time GNSS Monitoring & Landslide Early Warning System',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* set the saved theme before the first paint, so the page does not flash the wrong colours */}
        <script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem('${THEME_KEY}')==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}` }} />
        {/* a tab that already finished loading must not flash the loading screen on refresh */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(sessionStorage.getItem('${GATE_KEY}')==='1')document.documentElement.dataset.gate='skip'}catch(e){}` }} />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" />
      </head>
      <body>
        <BackendGate>
          <LiveDataProvider>
            {children}
          </LiveDataProvider>
        </BackendGate>
      </body>
    </html>
  )
}