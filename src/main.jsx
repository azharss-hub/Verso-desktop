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
import { Home, Music, MicVocal, User, Disc3, Shuffle, Settings, MoreVertical, Play, Pause, SkipBack, SkipForward,
  Repeat1, Moon, Volume2, Star, ListMusic, PanelLeft, AudioLines } from 'lucide-react'
import { pill, card, IconButton, Cover } from './ui'
import { applyFont, saveFontFile } from './font'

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
  const [view, setView] = useState('home')
  const [menu, setMenu] = useState(null)
  const [collapsed, setCollapsed] = useState(() => read('collapsed', false))
  const [sideNav, setSideNav] = useState(() => read('sideNav', ['home', 'songs']))
  const [selected, setSelected] = useState([])
  const [recent, setRecent] = useState(() => read('recent', []))
  const [volume, setVolume] = useState(() => read('volume', 1))
  const [font, setFont] = useState(localStorage.getItem('font') || 'sf')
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
    const keys = ['recent', 'sideNav', 'collapsed', 'volume', 'font', 'fontData', 'favorites', 'playlists', 'offsets', 'hidden', 'stats', 'name', 'photo', 'theme', 'folder']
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

  useEffect(() => { applyFont(font).catch(() => setNotice('Font tidak bisa dimuat')) }, [font])
  useEffect(() => { audio.current.volume = volume }, [volume])
  useEffect(() => {
    if (song) store('recent', setRecent, [song.path, ...recent.filter((p) => p !== song.path)].slice(0, 10))
  }, [song?.path])

  const chooseFont = (value) => { localStorage.setItem('font', value); setFont(value) }
  const toggleIn = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])
  const byPaths = (paths) => paths.map((p) => songs.find((s) => s.path === p)).filter(Boolean)

  const shown = songs
    .map((s, i) => [s, i])
    .filter(([s]) => inSource(s) && `${s.title} ${s.artist}`.toLowerCase().includes(query.toLowerCase()))

  const NAV = [
    ['home', 'Home', Home], ['songs', 'Lagu', Music], ['lyrics', 'Lirik', MicVocal],
    ['artist', 'Artis', User], ['albums', 'Album', Disc3], ['mix', 'Mix', Shuffle],
  ]
  const go = (id) => {
    setMenu(null)
    setView(id)
    if (id === 'mix') startMix()
  }
  const item = 'block w-full rounded-xl px-3 py-2 text-left hover:bg-white/10'
  const popup = 'absolute z-20 max-h-[70vh] w-64 overflow-y-auto rounded-2xl border border-white/15 bg-[#232327] p-2 shadow-2xl'
  const favorite = (path) => store('favorites', setFavorites, toggleIn(favorites, path))
  const recentSongs = byPaths(recent)
  const frequent = byPaths(Object.entries(
    Object.values(stats.days).reduce((all, d) => {
      Object.entries(d).forEach(([p, v]) => (all[p] = (all[p] || 0) + v))
      return all
    }, {}),
  ).sort((a, b) => b[1] - a[1]).map(([p]) => p)).slice(0, 3)
  const today = Math.floor(Object.values(stats.days[day()] || {}).reduce((a, b) => a + b, 0) / 60)
  const hour = new Date().getHours()
  const greeting = hour < 11 ? 'pagi' : hour < 15 ? 'siang' : hour < 18 ? 'sore' : 'malam'

  const songRow = (s, i) => (
    <div key={s.path} className={`group flex items-center gap-3 rounded-2xl p-2 hover:bg-white/10 ${i === index ? 'bg-white/15' : ''}`}>
      <button onClick={() => setIndex(i)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Cover path={s.path} className="size-11" />
        <span className="min-w-0 flex-1">
          <span className="block truncate">{s.title}</span>
          <span className="block truncate text-sm text-white/50">{s.artist}</span>
        </span>
        {i === index && playing && <AudioLines size={16} />}
      </button>
      <input type="checkbox" aria-label="Pilih" checked={selected.includes(s.path)} onChange={() => setSelected(toggleIn(selected, s.path))} />
      <button title="Favorit" onClick={() => favorite(s.path)}><Star size={16} fill={favorites.includes(s.path) ? 'currentColor' : 'none'} /></button>
      <button title="Lainnya" onClick={(e) => setMenu({ song: s, y: Math.min(e.clientY, innerHeight - 220), x: Math.min(e.clientX, innerWidth - 270) })}><MoreVertical size={16} /></button>
    </div>
  )

  const songList = (
    <>
      <select className="mb-2 w-full rounded-full bg-[#24201c] px-4 py-2" value={source} onChange={(e) => setSource(e.target.value)}>
        <option value="all">Semua lagu</option>
        <option value="fav">Favorit</option>
        <option value="hidden">Disembunyikan</option>
        {Object.keys(playlists).map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
      {selected.length > 0 && (
        <div className="mb-2 flex gap-2 text-sm">
          <button className={pill} onClick={() => { setQueue([...queue, ...byPaths(selected)]); setSelected([]) }}>Antrekan {selected.length}</button>
          <button className={pill} onClick={() => setSelected([])}>Batal</button>
        </div>
      )}
      {shown.map(([s, i]) => songRow(s, i))}
    </>
  )

  const songCard = (s) => (
    <button key={s.path} className={card} onClick={() => playSong(s)}>
      <Cover path={s.path} className="aspect-square w-full" />
      <b className="mt-2 block truncate">{s.title}</b>
      <span className="block truncate text-sm text-white/50">{s.artist}</span>
    </button>
  )

  return (
    <div className="relative flex h-full flex-col gap-3 overflow-hidden p-3" style={{ isolation: 'isolate' }}>
      {theme === 'gradient' && <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br from-rose-500/40 via-fuchsia-500/30 to-sky-500/40" />}
      {theme === 'cover' && cover && <img src={cover} className="pointer-events-none absolute inset-0 -z-10 size-full scale-125 object-cover opacity-30 blur-3xl" />}
      <audio
        ref={audio}
        loop={repeat && sleep !== -1}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => { setPosition(e.target.currentTime); track(e.target.currentTime) }}
        onDurationChange={(e) => setDuration(e.target.duration || 0)}
        onEnded={() => (sleep === -1 ? setSleep(0) : step(1))}
      />
      <div className="flex min-h-0 flex-1 gap-3">
        {!full && (
          <aside className={`flex flex-col gap-2 rounded-3xl border border-white/10 bg-white/5 p-3 backdrop-blur-2xl ${collapsed ? 'w-16 items-center' : 'w-80'}`}>
            <IconButton icon={PanelLeft} label="Buka/tutup sidebar" onClick={() => store('collapsed', setCollapsed, !collapsed)} />
            {!collapsed && (
              <>
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer">
                    {photo ? <img src={photo} className="size-11 rounded-full" /> : <span className="grid size-11 place-items-center rounded-full bg-white/10"><User size={18} /></span>}
                    <input type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files[0])} />
                  </label>
                  <input className="min-w-0 flex-1 bg-transparent text-xl font-bold outline-none" placeholder="Nama kamu" value={name} maxLength={30}
                    onChange={(e) => { setName(e.target.value); localStorage.setItem('name', e.target.value) }} />
                </div>
                <input className="rounded-full bg-white/10 px-4 py-2 outline-none" placeholder="Cari" value={query} onChange={(e) => setQuery(e.target.value)} />
              </>
            )}
            {NAV.filter(([id]) => sideNav.includes(id)).map(([id, label, Icon]) => (
              <button key={id} title={label} onClick={() => go(id)}
                className={`flex items-center gap-3 rounded-full px-3 py-2 ${view === id ? 'bg-white/15' : 'hover:bg-white/10'} ${collapsed ? '' : 'w-full'}`}>
                <Icon size={18} />{!collapsed && label}
              </button>
            ))}
            {!collapsed && <div className="min-h-0 w-full flex-1 overflow-y-auto border-t border-white/10 pt-2">{songList}</div>}
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <nav className="flex flex-wrap items-center gap-2">
            {NAV.map(([id, label]) => (
              <button key={id} className={view === id ? 'rounded-full bg-white px-4 py-2 font-semibold text-black' : pill} onClick={() => go(id)}>{label}</button>
            ))}
            <span className="flex-1" />
            <div className="relative">
              <IconButton icon={MoreVertical} label="Lainnya" onClick={() => setMenu(menu === 'more' ? null : 'more')} />
              {menu === 'more' && (
                <div className={`${popup} right-0 top-12`}>
                  <button className={item} onClick={() => go('stats')}>Highlights</button>
                  <button className={item} onClick={() => go('queue')}>Antrean ({queue.length})</button>
                  <button className={item} onClick={() => { setMenu(null); openMini() }}>Pop-up lirik</button>
                  <button className={item} onClick={() => { setMenu(null); setFull(!full); setView('lyrics') }}>{full ? 'Keluar layar penuh' : 'Lirik layar penuh'}</button>
                  <button className={item} onClick={() => { setMenu(null); backup() }}>Backup</button>
                  <button className={item} onClick={() => { setMenu(null); restore() }}>Pulihkan</button>
                </div>
              )}
            </div>
            <div className="relative">
              <IconButton icon={Settings} label="Setelan" onClick={() => setMenu(menu === 'settings' ? null : 'settings')} />
              {menu === 'settings' && (
                <div className={`${popup} right-0 top-12 space-y-2`}>
                  <button className={item} onClick={() => { setMenu(null); pick() }}>Pilih folder musik</button>
                  <label className="block px-3 text-sm text-white/50">Font
                    <select className="mt-1 w-full rounded-lg bg-white/10 p-2 text-white" value={font} onChange={(e) => chooseFont(e.target.value)}>
                      <option className="text-black" value="sf">Verso (SF Pro)</option>
                      <option className="text-black" value="segoe">Segoe UI</option>
                      <option className="text-black" value="custom">File pilihanku</option>
                    </select>
                  </label>
                  <label className={`${item} cursor-pointer`}>Muat file font…
                    <input type="file" accept=".ttf,.otf,.woff,.woff2" hidden onChange={(e) => {
                      const file = e.target.files[0]
                      if (file) saveFontFile(file).then(() => { chooseFont('custom'); applyFont('custom') }).catch(() => setNotice('File font terlalu besar'))
                    }} />
                  </label>
                  <label className="block px-3 text-sm text-white/50">Latar
                    <select className="mt-1 w-full rounded-lg bg-white/10 p-2 text-white" value={theme}
                      onChange={(e) => { setTheme(e.target.value); localStorage.setItem('theme', e.target.value) }}>
                      <option className="text-black" value="cover">Cover album</option>
                      <option className="text-black" value="black">Hitam</option>
                      <option className="text-black" value="gradient">Gradien</option>
                    </select>
                  </label>
                  <p className="px-3 text-sm text-white/50">Tombol di sidebar</p>
                  {NAV.map(([id, label]) => (
                    <label key={id} className="flex gap-2 px-3">
                      <input type="checkbox" checked={sideNav.includes(id)} onChange={() => store('sideNav', setSideNav, toggleIn(sideNav, id))} />{label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </nav>
          <main className="flex-1 overflow-y-auto rounded-3xl border border-white/10 bg-black/20 px-6 py-5 backdrop-blur-2xl">
            {error && <p className="mb-3 text-sm text-red-300">{error}</p>}
            {notice && <p className="mb-3 text-sm text-white/60">{notice}</p>}
            {view === 'home' && (
              <div className="space-y-4">
                <div className={`${card} p-6`}>
                  <h1 className="text-2xl font-bold">Selamat {greeting}, {name || 'kamu'}</h1>
                  <p className="text-white/50">{today}m mendengarkan hari ini</p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className={card}><b>Sering diputar</b>
                    <div className="mt-2 flex gap-2">{frequent.map((s) => <button key={s.path} title={s.title} onClick={() => playSong(s)}><Cover path={s.path} className="size-11" /></button>)}</div>
                  </div>
                  <button className={card} onClick={() => go('stats')}><b>Highlights minggu ini</b><span className="mt-2 block text-white/50">Lihat rangkuman dengarmu</span></button>
                  <button className={card} onClick={() => go('queue')}><b>Antrean</b><span className="mt-2 block text-white/50">{queue.length} lagu menunggu</span></button>
                </div>
                <h2 className="text-white/70">Terakhir diputar</h2>
                <div className="grid grid-cols-3 gap-3 xl:grid-cols-5">{(recentSongs.length ? recentSongs : songs).slice(0, 5).map(songCard)}</div>
                {!songs.length && <button className={pill} onClick={pick}>Pilih folder musik</button>}
                {lines[current]?.text && (
                  <button className={`${card} w-full`} onClick={() => go('lyrics')}><span className="text-sm text-white/50">Sedang berjalan</span><b className="block text-2xl">{lines[current].text}</b></button>
                )}
              </div>
            )}
            {view === 'songs' && songList}
            {view === 'mix' && (
              <div>
                <button className={`${pill} mb-3`} onClick={startMix}>Susun ulang mix</button>
                {queue.map((s, i) => <button key={i} className={item} onClick={() => playSong(s)}>{s.title} <span className="text-white/50">{s.artist}</span></button>)}
                {!queue.length && <p className="text-white/40">Putar satu lagu, lalu susun mix (butuh internet).</p>}
              </div>
            )}
            {view === 'albums' && (album ? (
              <div>
                <button className={pill} onClick={() => setAlbum(null)}>← Semua album</button>
                <h1 className="my-3 text-3xl font-bold">{album}</h1>
                <button className={`${pill} mb-3`} onClick={() => {
                  const list = albums.find(([n]) => n === album)?.[1] || []
                  if (list.length) { playSong(list[0]); setQueue(list.slice(1)) }
                }}>▶ Putar album</button>
                {(albums.find(([n]) => n === album)?.[1] || []).map((s) => (
                  <button key={s.path} className={item} onClick={() => playSong(s)}>{s.title} <span className="text-white/50">{s.artist}</span></button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3 xl:grid-cols-5">
                {albums.map(([n, list]) => (
                  <button key={n} className={card} onClick={() => setAlbum(n)}>
                    <Cover path={list[0].path} className="aspect-square w-full" />
                    <b className="mt-2 block truncate">{n}</b>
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
      {menu?.song && (
        <div className={`${popup} !fixed`} style={{ top: menu.y, left: menu.x }} onClick={() => setMenu(null)}>
          <button className={item} onClick={() => setQueue([menu.song, ...queue])}>Putar berikutnya</button>
          <button className={item} onClick={() => setQueue([...queue, menu.song])}>Tambah ke antrean</button>
          <button className={item} onClick={() => store('hidden', setHidden, toggleIn(hidden, menu.song.path))}>{hidden.includes(menu.song.path) ? 'Tampilkan lagi' : 'Sembunyikan'}</button>
          <button className={item} onClick={() => invoke('reveal', { path: menu.song.path })}>Buka di Explorer</button>
        </div>
      )}
      {menu && <div className="fixed inset-0 z-10" onClick={() => setMenu(null)} />}
      <footer className="flex items-center gap-3 rounded-3xl border border-white/10 bg-white/10 p-3 backdrop-blur-2xl">
        <Cover path={song?.path} className="size-14" />
        <div className="w-40 truncate">
          <b>{song?.title ?? 'Verso'}</b>
          <div className="truncate text-sm text-white/60">{song?.artist}</div>
        </div>
        <button title="Suka" onClick={() => song && favorite(song.path)}><Star size={20} fill={song && favorites.includes(song.path) ? 'currentColor' : 'none'} /></button>
        <IconButton icon={MicVocal} label="Lirik" active={view === 'lyrics'} onClick={() => setView(view === 'lyrics' ? 'home' : 'lyrics')} />
        <IconButton icon={SkipBack} label="Sebelumnya" onClick={() => step(-1)} />
        <IconButton icon={playing ? Pause : Play} label="Putar atau jeda" onClick={toggle} />
        <IconButton icon={SkipForward} label="Berikutnya" onClick={() => step(1)} />
        <span className="text-sm tabular-nums">{time(position)}</span>
        <input type="range" className="min-w-0 flex-1 accent-white" max={duration} step="0.1" value={position}
          onChange={(e) => (audio.current.currentTime = +e.target.value)} />
        <span className="text-sm tabular-nums">{time(duration)}</span>
        <IconButton icon={Shuffle} label="Acak" active={shuffle} onClick={() => setShuffle(!shuffle)} />
        <IconButton icon={Repeat1} label="Ulang 1 lagu" active={repeat} onClick={() => setRepeat(!repeat)} />
        <label className="flex items-center gap-1" title="Sleep timer"><Moon size={18} />
          <select className="w-16 rounded-full bg-[#24201c] p-1 text-sm" value={sleep} onChange={(e) => setSleep(+e.target.value)}>
            {[0, 15, 30, 45, 60].map((m) => <option key={m} value={m}>{m ? `${m} m` : 'Off'}</option>)}
            <option value={-1}>Akhir</option>
          </select>
        </label>
        <Volume2 size={18} />
        <input type="range" aria-label="Volume" className="w-24 accent-white" max="1" step="0.01" value={volume}
          onChange={(e) => store('volume', setVolume, +e.target.value)} />
        <IconButton icon={ListMusic} label="Antrean" active={view === 'queue'} onClick={() => setView('queue')} />
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')).render(location.search === '?mini' ? <Mini /> : <App />)
