import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke, convertFileSrc } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { emit, listen } from '@tauri-apps/api/event'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { parseLrc } from './lrc'
import { day, loadStats, saveStats } from './stats'
import Highlights from './Highlights'
import Mini from './Mini'
import Artist from './Artist'
import { read, mix, copyLyricCard } from './extras'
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
  const [favorites, setFavorites] = useState(() => read('favorites', []))
  const [playlists, setPlaylists] = useState(() => read('playlists', {}))
  const [offsets, setOffsets] = useState(() => read('offsets', {}))
  const [source, setSource] = useState('all')
  const [listName, setListName] = useState('')
  const [repeat, setRepeat] = useState(false)
  const [sleep, setSleep] = useState(0)
  const [full, setFull] = useState(false)
  const [notice, setNotice] = useState('')
  const [hidden, setHidden] = useState(() => read('hidden', []))
  const [album, setAlbum] = useState(null)
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'cover')
  const last = useRef(0)
  const controls = useRef({})
  const song = songs[index]
  const offset = offsets[song?.path] || 0
  const current = lines.findLastIndex((l) => l.time + offset <= position)
  const inSource = (s) =>
    source === 'hidden'
      ? hidden.includes(s.path)
      : !hidden.includes(s.path) &&
        (source === 'all' || (source === 'fav' ? favorites : playlists[source] || []).includes(s.path))
  const store = (key, set, value) => {
    localStorage.setItem(key, JSON.stringify(value))
    set(value)
  }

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
    const pool = songs.map((s, i) => i).filter((i) => inSource(songs[i]))
    if (!pool.length) return
    const at = pool.indexOf(index)
    const next = shuffle
      ? pool[Math.floor(Math.random() * pool.length)]
      : pool[at < 0 ? 0 : (at + dir + pool.length) % pool.length]
    if (next === index) audio.current.play()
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

  useEffect(() => {
    if (sleep <= 0) return
    const timer = setTimeout(() => { audio.current.pause(); setSleep(0) }, sleep * 60000)
    return () => clearTimeout(timer)
  }, [sleep])

  useEffect(() => {
    const key = (e) => {
      if (e.code === 'Escape') setFull(false)
      if (e.code !== 'Space' || /INPUT|SELECT|BUTTON/.test(e.target.tagName)) return
      e.preventDefault()
      controls.current.toggle()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  async function startMix() {
    if (!song) return
    setNotice('Menyusun mix…')
    try {
      const picked = await mix(song, songs)
      setQueue(picked)
      setNotice(picked.length ? `${picked.length} lagu masuk antrean` : 'Belum ada lagu mirip')
    } catch {
      setNotice('Mix butuh internet')
    }
  }

  const albums = Object.entries(
    songs.filter((s) => !hidden.includes(s.path) && s.album).reduce((all, s) => ({ ...all, [s.album]: [...(all[s.album] || []), s] }), {}),
  ).sort((a, b) => a[0].localeCompare(b[0]))

  const playSong = (s) => setIndex(songs.findIndex((x) => x.path === s.path))

  async function backup() {
    const path = await save({ defaultPath: 'verso-backup.json', filters: [{ name: 'JSON', extensions: ['json'] }] })
    if (!path) return
    const keys = ['favorites', 'playlists', 'offsets', 'hidden', 'stats', 'name', 'photo', 'theme', 'folder']
    const data = Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)]).filter(([, v]) => v !== null))
    await invoke('write_backup', { path, data: JSON.stringify({ app: 'Verso', data }) })
    setNotice('Backup disimpan')
  }

  async function restore() {
    const path = await open({ filters: [{ name: 'JSON', extensions: ['json'] }] })
    if (!path) return
    try {
      const file = JSON.parse(await invoke('read_backup', { path }))
      if (file.app !== 'Verso') throw new Error()
      Object.entries(file.data).forEach(([k, v]) => localStorage.setItem(k, v))
      location.reload()
    } catch {
      setNotice('File backup tidak valid')
    }
  }

  const shown = songs
    .map((s, i) => [s, i])
    .filter(([s]) => inSource(s) && `${s.title} ${s.artist}`.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="relative flex h-full flex-col gap-3 overflow-hidden p-3">
      {theme === 'gradient' && <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-rose-500/40 via-fuchsia-500/30 to-sky-500/40" />}
      {theme === 'cover' && cover && <img src={cover} className="pointer-events-none absolute inset-0 -z-0 size-full scale-125 object-cover opacity-40 blur-3xl" />}
      <audio
        ref={audio}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => { setPosition(e.target.currentTime); track(e.target.currentTime) }}
        onDurationChange={(e) => setDuration(e.target.duration || 0)}
        loop={repeat && sleep !== -1}
        onEnded={() => (sleep === -1 ? setSleep(0) : step(1))}
      />
      <div className="relative flex min-h-0 flex-1 gap-3">
        <aside className={`${full ? 'hidden' : 'flex'} w-80 flex-col rounded-3xl border border-white/10 bg-white/5 p-3 backdrop-blur-2xl`}>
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
          <select className="mb-2 rounded-full bg-[#24201c] px-4 py-2" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="all">Semua lagu</option>
            <option value="fav">Favorit</option>
            <option value="hidden">Disembunyikan</option>
            {Object.keys(playlists).map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          {error && <p className="text-sm text-red-300">{error}</p>}
          <div className="flex-1 overflow-y-auto">
            {shown.map(([s, i]) => (
              <div key={s.path} className={`flex items-center rounded-xl hover:bg-white/10 ${i === index ? 'bg-white/15' : ''}`}>
                <button onClick={() => setIndex(i)} className="min-w-0 flex-1 truncate px-3 py-2 text-left">
                  {s.title}
                  <span className="block truncate text-sm text-white/50">{s.artist}</span>
                </button>
                <button title="Favorit" className="px-1 text-white/70"
                  onClick={() => store('favorites', setFavorites, favorites.includes(s.path) ? favorites.filter((p) => p !== s.path) : [...favorites, s.path])}>
                  {favorites.includes(s.path) ? '★' : '☆'}
                </button>
                <button title="Putar berikutnya" className="px-1 text-white/50" onClick={() => setQueue([s, ...queue])}>↱</button>
                <button title="Sembunyikan / tampilkan" className="px-1 text-white/50"
                  onClick={() => store('hidden', setHidden, hidden.includes(s.path) ? hidden.filter((p) => p !== s.path) : [...hidden, s.path])}>⊘</button>
                <button title="Buka di Explorer" className="px-1 text-white/50" onClick={() => invoke('reveal', { path: s.path })}>⤴</button>
                <button title="Tambah ke antrean" className="px-3 text-white/50" onClick={() => setQueue([...queue, s])}>＋</button>
              </div>
            ))}
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <nav className="flex flex-wrap gap-2 text-sm">
            {[['lyrics', 'Lirik'], ['queue', `Antrean (${queue.length})`], ['albums', 'Album'], ['artist', 'Artis'], ['stats', 'Highlights']].map(([id, label]) => (
              <button key={id} className={`${btn} ${view === id ? 'bg-white/30' : ''}`} onClick={() => setView(id)}>{label}</button>
            ))}
            <button className={`${btn} ml-auto`} onClick={startMix}>Mix serupa</button>
            <button className={btn} onClick={() => { setFull(!full); setView('lyrics') }}>{full ? 'Keluar' : 'Layar penuh'}</button>
            <button className={btn} onClick={backup}>Backup</button>
            <button className={btn} onClick={restore}>Pulihkan</button>
            <button className={btn} onClick={openMini}>Pop-up lirik</button>
          </nav>
          <main className="flex-1 overflow-y-auto rounded-3xl border border-white/10 bg-black/20 px-8 py-6 backdrop-blur-2xl">
            {notice && <p className="mb-3 text-sm text-white/60">{notice}</p>}
            {view === 'albums' && (album ? (
              <div>
                <button className={btn} onClick={() => setAlbum(null)}>← Semua album</button>
                <h1 className="my-3 text-3xl font-bold">{album}</h1>
                <button className={`${btn} mb-3`} onClick={() => {
                  const list = albums.find(([n]) => n === album)?.[1] || []
                  if (list.length) { playSong(list[0]); setQueue(list.slice(1)) }
                }}>▶ Putar album</button>
                {(albums.find(([n]) => n === album)?.[1] || []).map((s) => (
                  <button key={s.path} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-white/10" onClick={() => playSong(s)}>
                    {s.title} <span className="text-white/50">{s.artist}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {albums.map(([n, list]) => (
                  <button key={n} className="rounded-3xl border border-white/10 bg-white/5 p-4 text-left hover:bg-white/10" onClick={() => setAlbum(n)}>
                    <b className="block truncate">{n}</b>
                    <span className="block truncate text-sm text-white/50">{list[0].artist} · {list.length} lagu</span>
                  </button>
                ))}
                {!albums.length && <p className="text-white/40">Tag album belum ada.</p>}
              </div>
            ))}
            {view === 'artist' && <Artist name={song?.artist} />}
            {view === 'queue' && queue.length > 0 && (
              <div className="mb-4 flex gap-2">
                <input className="rounded-full bg-white/10 px-4 py-2 outline-none" placeholder="Nama playlist" value={listName} onChange={(e) => setListName(e.target.value)} />
                <button className={btn} onClick={() => {
                  const key = listName.trim()
                  if (!key || ['all', 'fav', 'hidden'].includes(key)) return
                  store('playlists', setPlaylists, { ...playlists, [key]: queue.map((s) => s.path) })
                  setListName('')
                  setNotice(`Playlist “${key}” disimpan`)
                }}>Simpan</button>
              </div>
            )}
            {view === 'lyrics' && lines.length > 0 && (
              <div className="sticky top-0 flex justify-end gap-2 text-sm">
                <button className={btn} onClick={() => store('offsets', setOffsets, { ...offsets, [song.path]: offset - 0.5 })}>−0,5 d</button>
                <button className={btn} onClick={() => store('offsets', setOffsets, { ...offsets, [song.path]: offset + 0.5 })}>+0,5 d</button>
                <button className={btn} onClick={() => lines[current]?.text && copyLyricCard(song, lines[current].text, cover)
                  .then(() => setNotice('Kartu lirik disalin, tinggal tempel')).catch(() => setNotice('Gagal menyalin'))}>Salin kartu lirik</button>
                <button className={btn} onClick={() => copyLyricCard(song, song.title, cover)
                  .then(() => setNotice('Kartu lagu disalin')).catch(() => setNotice('Gagal menyalin'))}>Salin kartu lagu</button>
                <select className="rounded-full bg-[#24201c] px-3" value={theme}
                  onChange={(e) => { setTheme(e.target.value); localStorage.setItem('theme', e.target.value) }}>
                  <option value="cover">Latar cover</option>
                  <option value="black">Latar hitam</option>
                  <option value="gradient">Latar gradien</option>
                </select>
              </div>
            )}
            {view === 'stats' && <Highlights stats={stats} songs={songs} />}
            {view === 'queue' && (queue.length ? queue.map((s, i) => (
              <div key={i} className="flex py-2">
                <span className="flex-1 truncate">{s.title} <span className="text-white/50">{s.artist}</span></span>
                <button className="px-2" title="Naikkan" disabled={!i} onClick={() => {
                  const next = [...queue]
                  ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
                  setQueue(next)
                }}>↑</button>
                <button onClick={() => setQueue(queue.filter((_, k) => k !== i))}>✕</button>
              </div>
            )) : <p className="text-white/40">Antrean kosong. Tekan ＋ di daftar lagu.</p>)}
            {view === 'lyrics' && (
              <div className="py-[25vh]">
                {lines.length === 0 && <p className="text-white/40">{song ? 'Lirik tidak ditemukan' : 'Pilih lagu'}</p>}
                {lines.map((l, i) => (
                  <p key={i} ref={i === current ? activeLine : null}
                    onClick={() => (audio.current.currentTime = Math.max(0, l.time + offset))}
                    className={`cursor-pointer py-2 text-3xl font-bold transition-colors ${i === current ? 'text-white' : 'text-white/30'}`}>
                    {i === current && l.words
                      ? l.words.map(([at, text], k) => (
                        <span key={k} className={(at ?? l.time) + offset <= position ? '' : 'text-white/35'}>{text}</span>
                      ))
                      : l.text || '♪'}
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
        <button className={`${btn} ${repeat ? 'bg-white/30' : ''}`} onClick={() => setRepeat(!repeat)}>Ulang 1</button>
        <select className="rounded-full bg-[#24201c] px-3 py-2" value={sleep} onChange={(e) => setSleep(+e.target.value)}>
          {[0, 15, 30, 45, 60].map((m) => <option key={m} value={m}>{m ? `Tidur ${m} m` : 'Sleep timer'}</option>)}
          <option value={-1}>Akhir lagu ini</option>
        </select>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')).render(location.search === '?mini' ? <Mini /> : <App />)
