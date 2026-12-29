import geometry from '../brand/mark-geometry.json'

/** The brand mark, rebuilt from measurements of the supplied file. */
export function Mark({ height = 28, title }: { height?: number; title?: string }) {
  return (
    <svg class="mark" viewBox={geometry.viewBox} height={height} width={(height * 528) / 748} fill="currentColor" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      {geometry.pieces.map((p) => (
        <path key={p.id} data-piece={p.id} d={p.d} transform={'m' in p ? (p.m as string) : undefined} />
      ))}
    </svg>
  )
}

/* Official X mark. */
export const XIcon = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
    <path d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z" />
  </svg>
)

/* GitHub Octicon "mark-github". */
export const GitHubIcon = () => (
  <svg viewBox="0 0 16 16" width="19" height="19" fill="currentColor" aria-hidden="true">
    <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
  </svg>
)

/* Official Telegram mark, one colour. */
export const TelegramIcon = () => (
  <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
  </svg>
)

const line = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round' as const, 'stroke-linejoin': 'round' as const }
export const CopyIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" {...line}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 3.5v-.3c0-.4-.3-.7-.7-.7H3.2c-.4 0-.7.3-.7.7v6.6c0 .4.3.7.7.7h.3" />
  </svg>
)
export const CheckIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" {...line}>
    <path d="m3 8.5 3.2 3L13 4.5" />
  </svg>
)
export const ExternalIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" {...line}>
    <path d="M6 3.5H3.5v9h9V10M9.5 3h3.5v3.5M13 3 7.5 8.5" />
  </svg>
)
export const CloseIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" {...line}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </svg>
)
export const MenuIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <path d="M3 7h14M3 13h14" />
  </svg>
)
export const SearchIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <circle cx="8.8" cy="8.8" r="5.3" />
    <path d="m12.8 12.8 4 4" />
  </svg>
)
export const GridIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <path d="M3.2 3.2h5.6v7.6H3.2zM11.2 3.2h5.6v4h-5.6zM3.2 13.2h5.6v3.6H3.2zM11.2 9.6h5.6v7.2h-5.6z" />
  </svg>
)
export const PlusIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <path d="M10 3.6v12.8M3.6 10h12.8" />
  </svg>
)
export const ListIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <path d="M3.2 4h3v3h-3zM3.2 12.9h3v3h-3zM9.4 5.5h7.4M9.4 14.4h7.4" />
  </svg>
)
export const ExploreIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <circle cx="10" cy="10" r="7" />
    <path d="m13 7-1.800 4.200L7 13l1.800-4.200z" />
  </svg>
)
export const TokensIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <ellipse cx="10" cy="5.600" rx="6.400" ry="2.600" />
    <path d="M3.600 5.600v8.800c0 1.400 2.900 2.600 6.400 2.600s6.400-1.200 6.400-2.600V5.600M3.600 10c0 1.400 2.900 2.600 6.400 2.600s6.400-1.200 6.400-2.600" />
  </svg>
)
export const LockIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <path d="M3.8 9h12.4v7.8H3.8zM6.4 9V6.4A3.4 3.4 0 0 1 9.8 3h.4a3.4 3.4 0 0 1 3.4 3.4V9M10 12v1.8" />
  </svg>
)
export const FlameIcon = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" {...line}>
    <path d="M10.4 2.8c.5 3-3.9 4.700-4.900 8.300-.9 3.300 1.500 6.100 4.600 6.100s5.300-2.500 4.900-5.500c-.3-2-1.500-2.900-1.900-4.500-.9.600-1.300 1.500-1.300 2.500-1.600-1.600-2.100-4.300-1.400-6.900Z" />
  </svg>
)
