import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

export const pill = 'rounded-full border border-white/10 bg-white/10 px-4 py-2 hover:bg-white/20'
export const card = 'rounded-2xl border border-white/10 bg-white/5 p-4 text-left hover:bg-white/10'

export function IconButton({ icon: Icon, label, active, ...props }) {
  return (
    <button title={label} aria-label={label} {...props}
      className={`grid size-10 shrink-0 place-items-center rounded-full ${active ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/20'}`}>
      <Icon size={18} />
    </button>
  )
}

const covers = new Map()
const getCover = (path) => {
  if (!covers.has(path)) covers.set(path, invoke('cover', { path }).catch(() => null))
  return covers.get(path)
}

// Cover baru dimuat saat terlihat di layar.
export function Cover({ path, className }) {
  const box = useRef(null)
  const [src, setSrc] = useState(null)
  useEffect(() => {
    setSrc(null)
    if (!path) return
    let stale = false
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      seen.disconnect()
      getCover(path).then((c) => !stale && setSrc(c))
    })
    seen.observe(box.current)
    return () => { stale = true; seen.disconnect() }
  }, [path])
  return (
    <div ref={box} className={`shrink-0 overflow-hidden rounded-xl bg-white/10 ${className}`}>
      {src && <img src={src} className="size-full object-cover" />}
    </div>
  )
}
