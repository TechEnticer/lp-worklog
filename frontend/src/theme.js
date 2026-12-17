export function applyTheme(themeObj, mode = 'dark') {
  if (!themeObj || !themeObj.cssVars) return
  const root = document.documentElement
  if (mode === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }

  const themeVars = themeObj.cssVars.theme || {}
  const paletteVars = themeObj.cssVars[mode] || themeObj.cssVars.dark || themeObj.cssVars.light || {}
  const merged = { ...themeVars, ...paletteVars }

  Object.entries(merged).forEach(([key, val]) => {
    if (typeof val === 'string' && val.trim()) {
      root.style.setProperty(`--${key}`, val.trim())
    }
  })
}
