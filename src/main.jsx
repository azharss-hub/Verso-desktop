import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke, convertFileSrc } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { parseLrc } from './lrc'
import './style.css'

const time = (s = 0) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const btn = 'rounded-full bg-white/10 px-4 py-2 hover:bg-white/20'

function App() {
  const audio = useRef(null)
  const activeLine = useRef(null)
  const [songs, setSongs] = useState([])
  const [index, setIndex] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const [shuffle, setShuffle] = useState(false)
  const [lines, setLines] = useState([])
  const [cover, setCover] = useState(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const song = songs[index]
  const current = lines.findLastIndex((l) => l.time <= position)

  async function load(folder) {
    setError('')
    try {
      setSongs(await invoke('scan', { folder }))
      setIndex(-1)
      localStorage.setItem('folder', folder)
    } catch (e) {
      setError(String(e))
    }
  }

  async function pick() {
    const folder = await open({ directory: true })
    if (folder) load(folder)
  }

  useEffect(() => {
    const saved = localStorage.getItem('folder')
    if (saved) load(saved)
  }, [])

  useEffect(() => {
    if (!song) return
    let stale = false
    setLines([])
    setCover(null)
    audio.current.src = convertFileSrc(song.path)
    audio.current.play().catch(() => setError('File ini tidak bisa diputar'))
    invoke('lyrics', { path: song.path }).then((t) => !stale && setLines(parseLrc(t ?? '')))
    invoke('cover', { path: song.path }).then((c) => !stale && setCover(c))
    return () => { stale = true }
  }, [song?.path])

  useEffect(() => {
    activeLine.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [current])

  function step(dir) {
    if (!songs.length) return
    const next = shuffle
      ? Math.floor(Math.random() * songs.length)
      : (index + dir + songs.length) % songs.length
    setIndex(next)
  }

  const toggle = () => {
    if (!song) return step(1)
    audio.current.paused ? audio.current.play() : audio.current.pause()
  }

  const shown = songs
    .map((s, i) => [s, i])
    .filter(([s]) => `${s.title} ${s.artist}`.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <audio
        ref={audio}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setPosition(e.target.currentTime)}
        onDurationChange={(e) => setDuration(e.target.duration || 0)}
        onEnded={() => step(1)}
      />
      <div className="flex min-h-0 flex-1 gap-3">
        <aside className="flex w-80 flex-col rounded-3xl bg-white/5 p-3">
          <button className={btn} onClick={pick}>Pilih folder musik</button>
          <input className="my-2 rounded-full bg-white/5 px-4 py-2 outline-none" placeholder="Cari"
            value={query} onChange={(e) => setQuery(e.target.value)} />
          {error && <p className="text-sm text-red-300">{error}</p>}
          <div className="flex-1 overflow-y-auto">
            {shown.map(([s, i]) => (
              <button key={s.path} onClick={() => setIndex(i)}
                className={`block w-full truncate rounded-xl px-3 py-2 text-left hover:bg-white/10 ${i === index ? 'bg-white/15' : ''}`}>
                {s.title}
                <span className="block truncate text-sm text-white/50">{s.artist}</span>
              </button>
            ))}
          </div>
        </aside>
        <main className="flex-1 overflow-y-auto rounded-3xl bg-white/5 px-10 py-[30vh]">
          {lines.length === 0 && <p className="text-white/40">{song ? 'Lirik tidak ditemukan' : 'Pilih lagu'}</p>}
          {lines.map((l, i) => (
            <p key={i} ref={i === current ? activeLine : null}
              onClick={() => (audio.current.currentTime = Math.max(0, l.time))}
              className={`cursor-pointer py-2 text-3xl font-bold ${i === current ? 'text-white' : 'text-white/30'}`}>
              {l.text || '♪'}
            </p>
          ))}
        </main>
      </div>
      <footer className="flex items-center gap-4 rounded-3xl bg-white/10 p-3">
        {cover ? <img src={cover} className="size-14 rounded-xl object-cover" /> : <div className="size-14 rounded-xl bg-white/10" />}
        <div className="w-48 truncate">
          <b>{song?.title ?? 'Verso'}</b>
          <div className="truncate text-sm text-white/60">{song?.artist}</div>
        </div>
        <button className={btn} onClick={() => step(-1)}>⏮</button>
        <button className={btn} onClick={toggle}>{playing ? '⏸' : '▶'}</button>
        <button className={btn} onClick={() => step(1)}>⏭</button>
        <span className="text-sm tabular-nums">{time(position)}</span>
        <input type="range" className="flex-1 accent-white" max={duration} step="0.1" value={position}
          onChange={(e) => (audio.current.currentTime = +e.target.value)} />
        <span className="text-sm tabular-nums">{time(duration)}</span>
        <button className={`${btn} ${shuffle ? 'bg-white/30' : ''}`} onClick={() => setShuffle(!shuffle)}>Acak</button>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
