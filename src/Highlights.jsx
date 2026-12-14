import { useState } from 'react'
import { day, duration } from './stats'

const card = 'rounded-3xl border border-white/10 bg-white/5 p-5'
const sum = (values) => values.reduce((a, b) => a + b, 0)
const rank = (entries) => {
  const total = {}
  entries.forEach(([k, v]) => k && (total[k] = (total[k] || 0) + v))
  return Object.entries(total).sort((a, b) => b[1] - a[1])
}

export default function Highlights({ stats, songs }) {
  const [weekly, setWeekly] = useState(true)
  const days = weekly ? [0, 1, 2, 3, 4, 5, 6].map((i) => day(i)) : Object.keys(stats.days)
  const byPath = Object.fromEntries(songs.map((s) => [s.path, s]))
  const top = rank(days.flatMap((d) => Object.entries(stats.days[d] || {})))
    .filter(([p]) => byPath[p])
    .map(([p, sec]) => [byPath[p], sec])
  const artist = rank(top.map(([s, v]) => [s.artist, v]))[0]
  const genres = rank(top.map(([s, v]) => [s.genre, v])).slice(0, 3).map(([g]) => g)
  const hours = Array.from({ length: 24 }, (_, h) => sum(days.map((d) => stats.hours[`${d}|${h}`] || 0)))
  const peak = Math.max(...hours, 1)

  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <h1 className="flex-1 text-3xl font-bold">Highlights</h1>
        <button className="rounded-full bg-white/10 px-4 py-2" onClick={() => setWeekly(!weekly)}>
          {weekly ? 'Minggu ini' : 'Semua'}
        </button>
      </div>
      <div className={card}>
        <div className="text-xs text-white/50">TOTAL MENDENGARKAN</div>
        <div className="text-4xl font-bold">{duration(sum(days.flatMap((d) => Object.values(stats.days[d] || {}))))}</div>
        <div className="text-sm text-white/50">{sum(days.map((d) => stats.plays[d] || 0))} kali putar</div>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div className={card}>Artis teratas<b className="block text-xl">{artist?.[0] ?? '-'}</b></div>
        <div className={card}>Lagu teratas<b className="block truncate text-xl">{top[0]?.[0].title ?? '-'}</b></div>
        <div className={card}>Genre<b className="block text-xl">{genres.join(', ') || '-'}</b></div>
      </div>
      <div className={card}>
        Jam mendengarkan
        <div className="mt-3 flex h-16 items-center gap-1">
          {hours.map((v, h) => (
            <div key={h} title={`${h}.00`} className="flex-1 rounded-full bg-white/60"
              style={{ height: `${6 + (v / peak) * 94}%` }} />
          ))}
        </div>
      </div>
      <div className={card}>
        {top.slice(0, 10).map(([s, sec], i) => (
          <div key={s.path} className="flex gap-3 border-b border-white/5 py-2">
            <span className="w-6 text-white/50">{i + 1}</span>
            <span className="flex-1 truncate">{s.title} <span className="text-white/50">{s.artist}</span></span>
            <span className="text-sm">{duration(sec)}</span>
          </div>
        ))}
        {!top.length && <p className="text-white/50">Belum ada data. Putar lagu dulu.</p>}
      </div>
    </div>
  )
}
