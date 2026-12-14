import { useEffect, useState } from 'react'
import { artistInfo } from './extras'

export default function Artist({ name }) {
  const [info, setInfo] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let stale = false
    setInfo(null)
    setFailed(false)
    if (name) artistInfo(name).then((i) => !stale && setInfo(i)).catch(() => !stale && setFailed(true))
    return () => { stale = true }
  }, [name])
  if (!name) return <p className="text-white/40">Pilih lagu dulu.</p>
  if (failed) return <p className="text-white/40">Gagal memuat. Cek koneksi internet.</p>
  if (!info) return <p className="text-white/40">Memuat…</p>
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        {info.picture && <img src={info.picture} className="size-28 rounded-full" />}
        <h1 className="text-3xl font-bold">{info.name}</h1>
      </div>
      <p className="leading-relaxed text-white/70">{info.bio ?? 'Biografi belum tersedia.'}</p>
      <div className="grid grid-cols-4 gap-3">
        {info.albums.map((a) => (
          <div key={a.id}>
            <img src={a.cover_medium} className="w-full rounded-2xl" />
            <div className="truncate text-sm">{a.title}</div>
            <div className="text-xs text-white/50">{a.release_date?.slice(0, 4)}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-white/40">Sumber: Deezer, Wikipedia</p>
    </div>
  )
}
