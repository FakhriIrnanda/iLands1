'use client'
import { useEffect } from 'react'

/** Sets the browser tab title (which is also the default PDF file name) while mounted, then puts the old one back. */
export function useDocumentTitle(title: string | null) {
  useEffect(() => {
    if (!title) return
    const before = document.title
    document.title = title
    return () => { document.title = before }
  }, [title])
}
