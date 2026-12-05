import { FileUp, LoaderCircle } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface ReplayDropProps {
  disabled: boolean
  busy: boolean
  onFile: (file: File) => void
}

export function ReplayDrop({ disabled, busy, onFile }: ReplayDropProps) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    if (disabled) return
    const file = event.dataTransfer.files.item(0)
    if (file) onFile(file)
  }

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-8 text-center transition-colors',
        dragging ? 'border-primary bg-primary/5' : 'border-border',
      )}
    >
      <FileUp className="size-8 text-muted-foreground" aria-hidden />
      <div>
        <p className="font-medium">Arrastrá una replay acá</p>
        <p className="text-sm text-muted-foreground">Archivos .aoe2record de Age of Empires II: DE</p>
      </div>
      <Button disabled={disabled} onClick={() => input.current?.click()}>
        {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : null}
        {busy ? 'Analizando…' : 'Elegir replay'}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".aoe2record"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.item(0)
          if (file) onFile(file)
          event.target.value = ''
        }}
      />
    </div>
  )
}
