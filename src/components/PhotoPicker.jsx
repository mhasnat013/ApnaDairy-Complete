import { useRef } from 'react'
import Icon from './Icon'
import { PHOTO_MAX, photoProblem } from '../lib/support'

// pick up to 3 photos to send with a message: previews with a remove button, and an add button while there is room
export default function PhotoPicker({ files, onChange, onError, max = PHOTO_MAX, disabled = false }) {
  const input = useRef(null)
  const add = (list) => {
    const picked = [...list]
    const bad = picked.map(photoProblem).find(Boolean)
    const ok = picked.filter((f) => !photoProblem(f))
    const room = max - files.length
    onError?.(bad || (ok.length > room ? `You can send up to ${max} photos with a message.` : ''))
    if (ok.length && room > 0) onChange([...files, ...ok.slice(0, room)])
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {files.map((f, i) => (
        <Thumb key={`${f.name}-${f.size}-${i}`} file={f} onRemove={disabled ? null : () => onChange(files.filter((_, j) => j !== i))} />
      ))}
      {files.length < max && (
        <button type="button" className="btn-secondary btn-sm gap-1.5" onClick={() => input.current?.click()} disabled={disabled}>
          <Icon name="camera" size={16} /> {files.length ? 'Add another' : 'Add photos'}
          <span className="text-muted">({files.length}/{max})</span>
        </button>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
        onChange={(e) => { add(e.target.files); e.target.value = '' }} />
    </div>
  )
}

function Thumb({ file, onRemove }) {
  // show the picked file, then free its memory once it is drawn
  const show = (img) => {
    if (!img || img.dataset.done) return
    const u = URL.createObjectURL(file)
    img.dataset.done = '1'
    img.onload = img.onerror = () => URL.revokeObjectURL(u)
    img.src = u
  }
  return (
    <span className="relative h-16 w-16 overflow-hidden rounded-xl border border-line bg-cream-2">
      <img ref={show} alt={file.name} className="h-full w-full object-cover" />
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`}
          className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-forest-deep/80 text-cream hover:bg-forest-deep">
          <Icon name="x" size={12} />
        </button>
      )}
    </span>
  )
}
