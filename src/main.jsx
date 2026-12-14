import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke, convertFileSrc } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { emit, listen } from '@tauri-apps/api/event'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { parseLrc } from './lrc'
import { day, loadStats, saveStats } from './stats'
import Highlights from './Highlights'
import Mini from './Mini'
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
  const [view, setView] = useState('lyrics')
  const [queue, setQueue] = useState([])
  const [stats, setStats] = useState(loadStats)
  const [name, setName] = useState(localStorage.getItem('name') || '')
  const [photo, setPhoto] = useState(localStorage.getItem('photo'))
  const last = useRef(0)
  const controls = useRef({})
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
    setError('')
    last.current = 0
    audio.current.play().then(countPlay).catch(() => setError('File ini tidak bisa diputar'))
    invoke('lyrics', { path: song.path }).then((t) => !stale && setLines(parseLrc(t ?? '')))
    invoke('cover', { path: song.path }).then((c) => !stale && setCover(c))
    return () => { stale = true }
  }, [song?.path])

  useEffect(() => {
    activeLine.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [current, view])

  function step(dir) {
    if (!songs.length) return
    if (dir > 0 && queue.length) {
      setQueue(queue.slice(1))
      const at = songs.findIndex((s) => s.path === queue[0].path)
      if (at === index) audio.current.play()
      return setIndex(at)
    }
    const next = shuffle
      ? Math.floor(Math.random() * songs.length)
      : (index + dir + songs.length) % songs.length
    setIndex(next)
  }

  const toggle = () => {
    if (!song) return step(1)
    audio.current.paused ? audio.current.play() : audio.current.pause()
  }

  // Dipakai jendela mini dan tombol media keyboard.
  controls.current = { prev: () => step(-1), next: () => step(1), toggle }
  const miniState = {
    title: song ? `${song.title} — ${song.artist}` : 'Verso',
    previous: lines[current - 1]?.text,
    current: lines[current]?.text,
    next: lines[current + 1]?.text,
    playing,
  }
  const latest = useRef(miniState)
  latest.current = miniState

  useEffect(() => { emit('state', miniState) }, [miniState.title, current, playing, lines])

  useEffect(() => {
    const offs = [
      listen('control', (e) => controls.current[e.payload]()),
      listen('hello', () => emit('state', latest.current)),
    ]
    navigator.mediaSession.setActionHandler('nexttrack', () => controls.current.next())
    navigator.mediaSession.setActionHandler('previoustrack', () => controls.current.prev())
    return () => offs.forEach((o) => o.then((f) => f()))
  }, [])

  // Hitung waktu dengar dari selisih posisi, jadi seek tidak ikut terhitung.
  function track(now) {
    const delta = now - last.current
    last.current = now
    if (!song || delta <= 0 || delta > 2) return
    setStats((s) => {
      const d = day()
      const hour = `${d}|${new Date().getHours()}`
      const next = {
        ...s,
        days: { ...s.days, [d]: { ...s.days[d], [song.path]: (s.days[d]?.[song.path] || 0) + delta } },
        hours: { ...s.hours, [hour]: (s.hours[hour] || 0) + delta },
      }
      saveStats(next)
      return next
    })
  }

  function countPlay() {
    setStats((s) => {
      const next = { ...s, plays: { ...s.plays, [day()]: (s.plays[day()] || 0) + 1 } }
      saveStats(next)
      return next
    })
  }

  function pickPhoto(file) {
    if (!file) return
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const side = Math.min(image.width, image.height)
      canvas.getContext('2d').drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 128, 128)
      const data = canvas.toDataURL('image/jpeg', 0.9)
      localStorage.setItem('photo', data)
      setPhoto(data)
      URL.revokeObjectURL(image.src)
    }
    image.src = URL.createObjectURL(file)
  }

  async function openMini() {
    const old = await WebviewWindow.getByLabel('lyrics')
    if (old) return old.setFocus()
    new WebviewWindow('lyrics', {
      url: 'index.html?mini', title: 'Verso Lirik', width: 420, height: 230,
      alwaysOnTop: true, decorations: false,
    })
  }

  const shown = songs
    .map((s, i) => [s, i])
    .filter(([s]) => `${s.title} ${s.artist}`.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="relative flex h-full flex-col gap-3 overflow-hidden p-3">
      {cover && <img src={cover} className="pointer-events-none absolute inset-0 -z-0 size-full scale-125 object-cover opacity-40 blur-3xl" />}
      <audio
        ref={audio}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => { setPosition(e.target.currentTime); track(e.target.currentTime) }}
        onDurationChange={(e) => setDuration(e.target.duration || 0)}
        onEnded={() => step(1)}
      />
      <div className="relative flex min-h-0 flex-1 gap-3">
        <aside className="flex w-80 flex-col rounded-3xl bg-white/5 p-3">
          <div className="mb-3 flex items-center gap-3">
            <label className="cursor-pointer">
              {photo ? <img src={photo} className="size-11 rounded-full" /> : <div className="grid size-11 place-items-center rounded-full bg-white/15">+</div>}
              <input type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files[0])} />
            </label>
            <input className="w-full bg-transparent text-xl font-bold outline-none" placeholder="Nama kamu" value={name} maxLength={30}
              onChange={(e) => { setName(e.target.value); localStorage.setItem('name', e.target.value) }} />
          </div>
          <button className={btn} onClick={pick}>Pilih folder musik</button>
          <input className="my-2 rounded-full bg-white/5 px-4 py-2 outline-none" placeholder="Cari"
            value={query} onChange={(e) => setQuery(e.target.value)} />
          {error && <p className="text-sm text-red-300">{error}</p>}
          <div className="flex-1 overflow-y-auto">
            {shown.map(([s, i]) => (
              <div key={s.path} className={`flex items-center rounded-xl hover:bg-white/10 ${i === index ? 'bg-white/15' : ''}`}>
                <button onClick={() => setIndex(i)} className="min-w-0 flex-1 truncate px-3 py-2 text-left">
                  {s.title}
                  <span className="block truncate text-sm text-white/50">{s.artist}</span>
                </button>
                <button title="Tambah ke antrean" className="px-3 text-white/50" onClick={() => setQueue([...queue, s])}>＋</button>
              </div>
            ))}
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <nav className="flex gap-2">
            {[['lyrics', 'Lirik'], ['queue', `Antrean (${queue.length})`], ['stats', 'Highlights']].map(([id, label]) => (
              <button key={id} className={`${btn} ${view === id ? 'bg-white/30' : ''}`} onClick={() => setView(id)}>{label}</button>
            ))}
            <button className={`${btn} ml-auto`} onClick={openMini}>Pop-up lirik</button>
          </nav>
          <main className="flex-1 overflow-y-auto rounded-3xl border border-white/10 bg-black/20 px-8 py-6 backdrop-blur-2xl">
            {view === 'stats' && <Highlights stats={stats} songs={songs} />}
            {view === 'queue' && (queue.length ? queue.map((s, i) => (
              <div key={i} className="flex py-2">
                <span className="flex-1 truncate">{s.title} <span className="text-white/50">{s.artist}</span></span>
                <button onClick={() => setQueue(queue.filter((_, k) => k !== i))}>✕</button>
              </div>
            )) : <p className="text-white/40">Antrean kosong. Tekan ＋ di daftar lagu.</p>)}
            {view === 'lyrics' && (
              <div className="py-[25vh]">
                {lines.length === 0 && <p className="text-white/40">{song ? 'Lirik tidak ditemukan' : 'Pilih lagu'}</p>}
                {lines.map((l, i) => (
                  <p key={i} ref={i === current ? activeLine : null}
                    onClick={() => (audio.current.currentTime = Math.max(0, l.time))}
                    className={`cursor-pointer py-2 text-3xl font-bold transition-colors ${i === current ? 'text-white' : 'text-white/30'}`}>
                    {l.text || '♪'}
                  </p>
                ))}
              </div>
            )}
          </main>
        </div>
      </div>
      <footer className="relative flex items-center gap-4 rounded-3xl bg-white/10 p-3">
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

createRoot(document.getElementById('root')).render(location.search === '?mini' ? <Mini /> : <App />)
