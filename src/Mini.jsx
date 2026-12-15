import { useEffect, useState } from 'react'
import { emit, listen } from '@tauri-apps/api/event'
import { applyFont } from './font'
import { getCurrentWindow } from '@tauri-apps/api/window'

export default function Mini() {
  const [s, set] = useState({})
  useEffect(() => {
    applyFont(localStorage.getItem('font')).catch(() => {})
    const off = listen('state', (e) => set(e.payload))
    off.then(() => emit('hello'))
    return () => { off.then((f) => f()) }
  }, [])
  const button = (label, action) => (
    <button className="rounded-full px-4 py-1 hover:bg-white/15" onClick={() => emit('control', action)}>{label}</button>
  )
  return (
    <div data-tauri-drag-region className="flex h-full flex-col justify-between border border-white/15 bg-[#24201c] p-4 text-center">
      <div data-tauri-drag-region className="flex text-sm text-white/60">
        <button onClick={() => getCurrentWindow().close()}>✕</button>
        <span data-tauri-drag-region className="flex-1 truncate">{s.title}</span>
      </div>
      <div data-tauri-drag-region className="truncate text-sm text-white/40">{s.previous}</div>
      <div data-tauri-drag-region className="text-xl font-bold">{s.current || '♪'}</div>
      <div data-tauri-drag-region className="truncate text-white/40">{s.next}</div>
      <div>{button('⏮', 'prev')}{button(s.playing ? '⏸' : '▶', 'toggle')}{button('⏭', 'next')}</div>
    </div>
  )
}
