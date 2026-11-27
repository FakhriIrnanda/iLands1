// Shared design tokens. The actual colours live in app/globals.css (dark and light theme);
// these are references to them, so every component follows the theme switch automatically.
export const C = {
  critical : 'var(--c-critical)',
  warning  : 'var(--c-warning)',
  watch    : 'var(--c-watch)',
  normal   : 'var(--c-normal)',
  accent   : 'var(--c-accent)',
  surfaceDeep    : 'var(--c-deep)',
  surface        : 'var(--c-surface)',
  surfaceElevated: 'var(--c-elevated)',
  border   : 'var(--c-border)',
  textPrimary  : 'var(--c-text)',
  textSecondary: 'var(--c-muted)',
  textMono : 'var(--c-accent)',
}

/** A see-through version of a colour. `hex` is an alpha byte such as '44' (works with CSS variables, unlike appending it). */
export function fade(color: string, hex: string): string {
  return `color-mix(in srgb, ${color} ${Math.round((parseInt(hex, 16) / 255) * 100)}%, transparent)`
}

// Translucent "floating panel" surface for panels that sit on top of the map
export const GLASS = {
  background: 'var(--c-glass)',
  backdropFilter: 'blur(6px)',
  WebkitBackdropFilter: 'blur(6px)',
}
