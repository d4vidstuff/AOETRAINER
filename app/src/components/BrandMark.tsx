import { cn } from '@/lib/utils'

/** Emblema de AoE2 Trainer: escudo con un galón de rango (subir de nivel), que también es una A. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" aria-hidden className={cn('shrink-0', className)}>
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M128 14 L226 42 V118 C226 176 186 218 128 242 C70 218 30 176 30 118 V42 Z M128 64 L196 172 H160 L128 120 L96 172 H60 Z"
      />
    </svg>
  )
}
