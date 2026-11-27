'use client'
import { useEffect, useState } from 'react'
import { THEME_KEY } from './themeKey'

export type Theme = 'dark' | 'light'

const current = (): Theme => (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')

/** The theme on <html data-theme>, kept in sync for anything that cannot use CSS variables (canvas, map tiles). */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>('dark')
  useEffect(() => {
    setThemeState(current())
    const observer = new MutationObserver(() => setThemeState(current()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  const setTheme = (t: Theme) => {
    document.documentElement.dataset.theme = t
    try { localStorage.setItem(THEME_KEY, t) } catch {}        // private mode: the choice just is not remembered
  }
  return [theme, setTheme]
}
