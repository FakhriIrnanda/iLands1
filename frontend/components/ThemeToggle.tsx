'use client'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/lib/useTheme'

// Sliding switch: sun on the left (light), moon on the right (dark). The knob sits on the active side.
export default function ThemeToggle() {
  const [theme, setTheme] = useTheme()
  const dark = theme === 'dark'
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode"
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(dark ? 'light' : 'dark')} className="theme-switch no-print">
      <span className="theme-switch-knob" aria-hidden="true" />
      <Sun size={13} aria-hidden="true" />
      <Moon size={13} aria-hidden="true" />
    </button>
  )
}
