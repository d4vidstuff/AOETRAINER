import type { ReactNode } from 'react'

import { parseBlocks } from '@/lib/markdown'

// Markdown mínimo para las respuestas del coach: párrafos, listas, títulos y **negrita**.
// Se arma con elementos de React (nunca HTML del modelo).

function inline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, index) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={index} className="font-semibold text-foreground">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  )
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed">
      {parseBlocks(text).map((block, index) => {
        if (block.kind === 'h') return <p key={index} className="font-semibold text-primary">{inline(block.text)}</p>
        if (block.kind === 'p') return <p key={index} className="whitespace-pre-line">{inline(block.text)}</p>
        const List = block.kind === 'ul' ? 'ul' : 'ol'
        return (
          <List key={index} className={block.kind === 'ul' ? 'list-disc space-y-1 pl-5' : 'list-decimal space-y-1 pl-5'}>
            {block.items.map((item, i) => (
              <li key={i}>{inline(item)}</li>
            ))}
          </List>
        )
      })}
    </div>
  )
}
