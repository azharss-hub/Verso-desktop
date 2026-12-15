// Tidak ada file font yang dibundel: pakai font terpasang, atau file pilihan user.
export const FONTS = {
  sf: '"SF Pro Display","SF Pro Text","Segoe UI Variable","Segoe UI",sans-serif',
  segoe: '"Segoe UI Variable","Segoe UI",sans-serif',
  custom: '"VersoCustom","Segoe UI",sans-serif',
}

export async function applyFont(choice) {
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
