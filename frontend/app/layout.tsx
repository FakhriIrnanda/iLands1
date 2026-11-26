import type { Metadata } from 'next'
import './globals.css'
import { LiveDataProvider } from '@/lib/LiveDataContext'
import 'leaflet/dist/leaflet.css'
import BackendGate from '@/components/BackendGate'

export const metadata: Metadata = {
  title: 'MyLandslide — Intelligent Landslide Monitoring System',
  description: 'AI-Assisted Real-Time GNSS Monitoring & Landslide Early Warning System',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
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