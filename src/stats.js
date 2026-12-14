export const day = (ago = 0) => new Date(Date.now() - ago * 864e5).toLocaleDateString('sv')
export const loadStats = () => JSON.parse(localStorage.getItem('stats') || '{"days":{},"hours":{},"plays":{}}')
export const saveStats = (s) => localStorage.setItem('stats', JSON.stringify(s))
export const duration = (s) =>
  s >= 3600 ? `${Math.floor(s / 3600)} j ${Math.floor((s % 3600) / 60)} m` : `${Math.floor(s / 60)} m`
