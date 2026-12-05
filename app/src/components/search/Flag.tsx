import { cn } from '@/lib/utils'

// Banderas en SVG (country-flag-icons, MIT): Windows no dibuja los emojis de banderas.
const FLAGS = import.meta.glob('/node_modules/country-flag-icons/3x2/*.svg', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>

function flagUrl(code: string | null | undefined): string | null {
  if (!code) return null
  return FLAGS[`/node_modules/country-flag-icons/3x2/${code.toUpperCase()}.svg`] ?? null
}

export function Flag({ code, title, className }: { code: string | null | undefined; title?: string; className?: string }) {
  const url = flagUrl(code)
  if (!url) return null
  return (
    <img
      src={url}
      alt=""
      title={title}
      draggable={false}
      className={cn('inline-block h-3 w-[18px] shrink-0 rounded-[2px] object-cover ring-1 ring-black/30', className)}
    />
  )
}
