// Sama seperti Lyrics.kt: [mm:ss.xx] dan [offset:ms]
const TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

export function parseLrc(text) {
  const offset = Number(/\[offset:\s*([+-]?\d+)\]/i.exec(text)?.[1] ?? 0)
  return text
    .split(/\r?\n/)
    .flatMap((line) => {
      const body = line.replace(TAG, '').replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').trim()
      return [...line.matchAll(TAG)].map(([, m, s, f = '']) => ({
        time: (m * 60 + +s) + Number(f.padEnd(3, '0')) / 1000 - offset / 1000,
        text: body,
      }))
    })
    .sort((a, b) => a.time - b.time)
}
