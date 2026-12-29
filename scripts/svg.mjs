// Shared look for every image in this profile: graphite and silver, Mona Sans, one copper accent.
import { readFileSync } from 'node:fs'

const FONTS = JSON.parse(readFileSync(new URL('./fonts.json', import.meta.url), 'utf8'))
const TRACK = { display: -0.035, title: -0.02, body: 0 }

export const THEMES = {
  dark: { card: '#1a1d21', lift: '#23272d', line: '#31363c', hair: '#4a525a', fg: '#ebeef1', mut: '#a0a8b1', sig: '#e79b60' },
  light: { card: '#eff1f3', lift: '#ffffff', line: '#bdc2c7', hair: '#9aa1a9', fg: '#15191e', mut: '#4a525a', sig: '#a14512' },
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const measure = (text, font, size) =>
  [...text].reduce((w, c) => w + (FONTS[font].adv[c] ?? 620) / 1000 + TRACK[font], 0) * size

/** Break text into at most `max` lines that fit `width`; the last one gets an ellipsis if needed. */
export const wrap = (text, font, size, width, max = 3) => {
  const lines = ['']
  for (const word of text.trim().split(/\s+/)) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    if (measure(next, font, size) <= width || !lines.at(-1)) lines[lines.length - 1] = next
    else lines.push(word)
  }
  if (lines.length <= max) return lines
  const kept = lines.slice(0, max)
  while (measure(`${kept[max - 1]}…`, font, size) > width) kept[max - 1] = kept[max - 1].replace(/\s*\S+$/, '')
  kept[max - 1] += '…'
  return kept
}

export const text = (x, y, str, font, size, fill = 'fg', extra = '') =>
  `<text x="${x}" y="${y}" class="${font}" font-size="${size}" fill="var(--${fill})" ${extra}>${esc(str)}</text>`

export const svg = ({ w, h, theme, label, css = '', body, fonts = ['title', 'body'], faces = '' }) => {
  const face = fonts
    .map((f) => `@font-face{font-family:${f};src:url(data:font/woff2;base64,${FONTS[f].data}) format("woff2")}.${f}{font-family:${f},-apple-system,"Segoe UI",sans-serif;letter-spacing:${TRACK[f]}em}`)
    .join('')
  const vars = Object.entries(THEMES[theme]).map(([k, v]) => `--${k}:${v}`).join(';')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><style>${face}${faces}:root{${vars}}${css}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>${body}</svg>\n`
}

export const panel = (w, h, r = 14) =>
  `<rect x=".75" y=".75" width="${w - 1.5}" height="${h - 1.5}" rx="${r}" fill="var(--card)" stroke="var(--line)" stroke-width="1.5"/>`

export const arrow = (x, y, s = 12, color = 'mut') =>
  `<path class="arrow" d="M${x} ${y + s}L${x + s} ${y}M${x + s * 0.2} ${y}H${x + s}V${y + s * 0.8}" fill="none" stroke="var(--${color})" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`

/** `<picture>` for the README: phone and desktop, dark and light. Desktop sources come first on purpose. */
export const picture = (name, alt, { width = '100%', phone = true, ext = 'svg' } = {}) => {
  const f = (size, theme) => `./assets/${name}${size ? `-${size}` : ''}-${theme}.${ext}`
  const dark = '(prefers-color-scheme: dark)'
  const sources = phone
    ? [
        [`(min-width: 601px) and ${dark}`, f('', 'dark')],
        [`(max-width: 600px) and ${dark}`, f('phone', 'dark')],
        ['(max-width: 600px)', f('phone', 'light')],
      ]
    : [[dark, f('', 'dark')]]
  return `<picture>${sources.map(([m, s]) => `<source media="${m}" srcset="${s}">`).join('')}<img src="${f('', 'light')}" width="${width}" alt="${esc(alt)}"></picture>`
}
