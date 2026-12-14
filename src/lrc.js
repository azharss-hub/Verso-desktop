// Sama seperti Lyrics.kt: [mm:ss.xx] dan [offset:ms]
const TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

export function parseLrc(text) {
  const offset = Number(/\[offset:\s*([+-]?\d+)\]/i.exec(text)?.[1] ?? 0)
  return text
    .split(/\r?\n/)
    .flatMap((line) => {
      const raw = line.replace(TAG, '').trim()
      const body = raw.replace(/<\d+:\d+(?:[.:]\d+)?>/g, '')
      // Potongan per kata: [waktu awal | null, teks]
      const parts = raw.split(/<(\d+):(\d+(?:\.\d+)?)>/)
      const words = []
      for (let i = 0; i < parts.length; i += 3) {
        const at = i ? +parts[i - 2] * 60 + +parts[i - 1] - offset / 1000 : null
        if (parts[i]) words.push([at, parts[i]])
      }
      return [...line.matchAll(TAG)].map(([, m, s, f = '']) => ({
        time: (m * 60 + +s) + Number(f.padEnd(3, '0')) / 1000 - offset / 1000,
        text: body,
        words: words.length > 1 ? words : null,
      }))
    })
    .sort((a, b) => a.time - b.time)
}
