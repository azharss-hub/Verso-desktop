// Tidak ada file font yang dibundel: pakai font terpasang, atau file pilihan user.
export const FONTS = {
  sf: '"VersoFont","SF Pro Text","Segoe UI Variable","Segoe UI",sans-serif',
  segoe: '"Segoe UI Variable","Segoe UI",sans-serif',
  custom: '"VersoCustom","Segoe UI",sans-serif',
}

// Padanan VersoFont di Android. Taruh file sendiri di public/fonts/.
const WEIGHTS = [
  ['sf_regular', '400'],
  ['sf_medium', '500'],
  ['sf_semibold', '600'],
  ['sf_bold', '700'],
  ['sf_bold', '800'],
]

let versoFont
function loadVersoFont() {
  versoFont ??= Promise.all(
    WEIGHTS.map(async ([file, weight]) => {
      for (const ext of ['ttf', 'otf']) {
        try {
          const face = new FontFace('VersoFont', `url(/fonts/${file}.${ext})`, { weight })
          document.fonts.add(await face.load())
          return
        } catch {
          // File tidak ada: coba ekstensi lain, lalu pakai font cadangan.
        }
      }
    }),
  )
  return versoFont
}

export async function applyFont(choice) {
  if (!choice || choice === 'sf') await loadVersoFont()
  const data = localStorage.getItem('fontData')
  if (choice === 'custom' && data) {
    const face = new FontFace('VersoCustom', `url(${data})`)
    document.fonts.add(await face.load())
  }
  document.body.style.fontFamily = FONTS[choice] || FONTS.sf
}

export function saveFontFile(file) {
  return new Promise((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        localStorage.setItem('fontData', reader.result)
        done()
      } catch (e) { fail(e) }
    }
    reader.readAsDataURL(file)
  })
}
