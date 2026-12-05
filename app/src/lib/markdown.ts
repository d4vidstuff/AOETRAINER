// Bloques de Markdown mínimo (ver components/coach-ai/Markdown.tsx).

export type Block = { kind: 'p'; text: string } | { kind: 'h'; text: string } | { kind: 'ul'; items: string[] } | { kind: 'ol'; items: string[] }

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = []
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    const heading = line.match(/^#{1,4}\s+(.*)$/)
    const last = blocks[blocks.length - 1]
    if (bullet || numbered) {
      const kind = bullet ? 'ul' : 'ol'
      const item = (bullet ?? numbered)![1]
      if (last && last.kind === kind) last.items.push(item)
      else blocks.push({ kind, items: [item] })
    } else if (heading) {
      blocks.push({ kind: 'h', text: heading[1] })
    } else if (line.trim() === '') {
      blocks.push({ kind: 'p', text: '' })
    } else if (last && last.kind === 'p' && last.text !== '') {
      last.text += '\n' + line
    } else {
      blocks.push({ kind: 'p', text: line })
    }
  }
  return blocks.filter((b) => !(b.kind === 'p' && b.text === ''))
}
