import { fetch } from '@tauri-apps/plugin-http'

export const read = (key, fallback) => JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback))
const json = async (url) => (await fetch(url)).json()
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

async function deezerArtist(name) {
  const found = await json(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=5`)
  return found.data?.find((a) => same(a.name, name))
}

async function biography(name) {
  for (const lang of ['id', 'en']) {
    const page = await json(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name)}`)
    // Hanya ambil kalau halamannya memang soal musik.
    if (page.type === 'standard' && /musi|penyanyi|band|singer|rapper|grup/i.test(page.extract)) return page.extract
  }
}

export async function artistInfo(name) {
  const artist = await deezerArtist(name)
  const albums = artist ? (await json(`https://api.deezer.com/artist/${artist.id}/albums?limit=12`)).data : []
  return { name, picture: artist?.picture_medium, bio: await biography(name), albums: albums || [] }
}

export async function mix(seed, songs) {
  const artist = await deezerArtist(seed.artist)
  const related = artist ? (await json(`https://api.deezer.com/artist/${artist.id}/related`)).data || [] : []
  const similar = new Set(related.map((a) => a.name.toLowerCase()))
  const score = (s) =>
    (similar.has(s.artist.toLowerCase()) ? 5 : 0) + (same(s.artist, seed.artist) ? 2 : 0) +
    (seed.genre && s.genre === seed.genre ? 3 : 0)
  return songs
    .filter((s) => s.path !== seed.path && score(s) > 0)
    .map((s) => [s, score(s) + Math.random() * 2])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([s]) => s)
}

export async function copyLyricCard(song, text, cover) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 1080 })
  const c = canvas.getContext('2d')
  c.fillStyle = '#24201c'
  c.fillRect(0, 0, 1080, 1080)
  if (cover) {
    const image = new Image()
    image.src = cover
    await image.decode()
    c.filter = 'blur(60px) brightness(.45)'
    c.drawImage(image, -120, -120, 1320, 1320)
    c.filter = 'none'
    c.drawImage(image, 80, 80, 200, 200)
  }
  c.fillStyle = '#fff'
  c.font = 'bold 64px Segoe UI'
  let line = ''
  let y = 460
  for (const word of text.split(' ')) {
    if (c.measureText(`${line} ${word}`).width > 900) {
      c.fillText(line, 80, y)
      line = word
      y += 84
    } else line = `${line} ${word}`.trim()
  }
  c.fillText(line, 80, y)
  c.font = '36px Segoe UI'
  c.fillText(`${song.title} — ${song.artist}`, 80, 960)
  c.fillText('verso', 80, 1020)
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'))
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
}
