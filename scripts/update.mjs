// Redraws the parts of the profile that change: latest blog posts and the commit activity.
// Runs daily in GitHub Actions; `node scripts/update.mjs` does the same locally. No dependencies.
import { readFileSync, writeFileSync } from 'node:fs'
import { arrow, esc, panel, picture, svg, text, wrap } from './svg.mjs'

const USER = process.env.PROFILE_USER || 'Hitesh2498'
const FEED = 'https://dailyaipulse.blog/api/rss'
const root = new URL('../', import.meta.url)
const save = (name, data) => writeFileSync(new URL(`assets/${name}`, root), data)
const get = async (url, init = {}) => {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`${url} answered ${r.status}`)
  return r
}

/* ---------- latest posts ---------- */
const plain = (s = '') =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(apos|#39);/g, "'").replace(/&amp;/g, '&').trim()

async function posts() {
  const xml = await (await get(FEED)).text()
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 3).map(([, item]) => {
    const tag = (t) => plain(item.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1])
    return { title: tag('title'), url: tag('link'), topic: tag('category'), date: new Date(tag('pubDate')) }
  })
  if (!items.length || items.some((p) => !p.title || !p.url.startsWith('https://dailyaipulse.blog/') || isNaN(p.date))) throw new Error('The feed has no usable posts')

  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
  items.forEach((p, i) => {
    const meta = [p.topic, day.format(p.date)].filter(Boolean).join(' · ')
    for (const theme of ['dark', 'light'])
      for (const phone of [false, true]) {
        const w = phone ? 360 : 846
        const size = phone ? 19 : 22
        const lines = wrap(p.title, 'title', size, w - (phone ? 66 : 130), 2)
        const h = (phone ? 66 : 74) + lines.length * (size + 4)
        const css = `.beat{stroke-dasharray:14 114;animation:run 6s linear ${i * 2}s infinite both}@keyframes run{from{stroke-dashoffset:14}to{stroke-dashoffset:-100}}`
        const y = phone ? 36 : 42
        const body =
          panel(w, h) +
          lines.map((l, n) => text(phone ? 20 : 28, y + n * (size + 4), l, 'title', size)).join('') +
          text(phone ? 20 : 28, h - (phone ? 20 : 24), meta, 'body', phone ? 14 : 15, 'mut') +
          arrow(w - (phone ? 34 : 44), phone ? 22 : 28, phone ? 12 : 14) +
          `<path class="beat" pathLength="100" d="M16 ${h - 0.75}H${w - 16}" stroke="var(--sig)" stroke-width="1.5" fill="none"/>`
        save(`post-${i + 1}${phone ? '-phone' : ''}-${theme}.svg`, svg({ w, h, theme, label: p.title, css, body }))
      }
  })

  const block = items.map((p, i) => `<a href="${esc(p.url)}">${picture(`post-${i + 1}`, `${p.title} (${day.format(p.date)})`)}</a>`).join('\n')
  const file = new URL('README.md', root)
  const readme = readFileSync(file, 'utf8')
  const next = readme.replace(/(<!-- posts:start -->\n)[\s\S]*?(\n<!-- posts:end -->)/, (_, a, b) => a + block + b)
  if (!next.includes(block)) throw new Error('README.md has lost its posts markers')
  writeFileSync(file, next)
  console.log(`posts: ${items.map((p) => p.title).join(' | ')}`)
}

/* ---------- commits: totals, calendar and one heartbeat per week ---------- */
const SINCE = 2021 // the year the account was opened

/** GitHub's public calendar. It includes private work because the profile shares those counts. */
async function commits() {
  const page = async (query = '') => (await get(`https://github.com/users/${USER}/contributions${query}`)).text()
  const sum = (html) => {
    const n = html.match(/([\d,]+)\s+contributions?\s+in\s/)?.[1]
    if (!n) throw new Error('Could not read a total from the GitHub calendar')
    return Number(n.replace(/,/g, ''))
  }
  const years = Array.from({ length: new Date().getUTCFullYear() - SINCE + 1 }, (_, i) => SINCE + i)
  const [recent, ...perYear] = await Promise.all([page(), ...years.map((y) => page(`?from=${y}-01-01&to=${y}-12-31`))])
  const counts = Object.fromEntries([...recent.matchAll(/<tool-tip[^>]*for="(contribution-day-component-\d+-\d+)"[^>]*>\s*([\d,]+|No) contribution/g)].map(([, id, n]) => [id, n === 'No' ? 0 : Number(n.replace(/,/g, ''))]))
  const weeks = []
  for (const [cell] of recent.matchAll(/<td[^>]*data-date="[^>]*>/g)) {
    const [, id, day, week] = cell.match(/id="(contribution-day-component-(\d+)-(\d+))"/)
    ;(weeks[week] ??= [])[day] = { date: cell.match(/data-date="([\d-]+)"/)[1], level: Number(cell.match(/data-level="(\d)"/)[1]), count: counts[id] ?? 0 }
  }
  const total = perYear.reduce((n, html) => n + sum(html), 0)
  if (weeks.length < 50 || !total) throw new Error('The GitHub calendar looks incomplete')
  return { total, year: sum(recent), weeks }
}

const bump = (x, w) => Math.exp(-(x * x) / (w * w))
const beat = (p) => 0.1 * bump(p - 0.24, 0.07) - 0.16 * bump(p - 0.41, 0.035) + bump(p - 0.49, 0.045) - 0.3 * bump(p - 0.58, 0.035) + 0.18 * bump(p - 0.78, 0.08)
const SHADE = [0, 0.3, 0.52, 0.76, 1]

async function activity() {
  const { total, year, weeks } = await commits()
  const fmt = (n) => n.toLocaleString('en-US')
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
  for (const theme of ['dark', 'light'])
    for (const phone of [false, true]) {
      const data = phone ? weeks.slice(-26) : weeks
      const [w, pad, left] = phone ? [360, 20, 20] : [846, 28, 64]
      const pitch = (w - pad - left) / data.length
      const cell = pitch * 0.8
      const top = phone ? 122 : 132
      const amp = phone ? 40 : 46
      const base = top + pitch * 7 + amp + (phone ? 18 : 22)
      const h = Math.round(base + (phone ? 58 : 60))
      const T = 8

      let body = panel(w, h)
      const num = phone ? 32 : 40
      const second = phone ? 194 : 330
      body += text(pad, phone ? 46 : 56, fmt(total), 'display', num) + text(pad, phone ? 69 : 81, phone ? 'commits & more, all time' : 'commits & contributions, all time', 'body', phone ? 13.5 : 15, 'mut')
      body += text(second, phone ? 46 : 56, fmt(year), 'display', num) + text(second, phone ? 69 : 81, 'in the last year', 'body', phone ? 13.5 : 15, 'mut')

      let last = -9
      data.forEach((week, i) => {
        const x = left + i * pitch
        const days = week.filter(Boolean)
        const first = days.find((d) => d.date.endsWith('-01')) ?? (i === 0 ? days[0] : null)
        if (first && i - last >= 3 && i < data.length - 2 && !(i === 0 && data.slice(1, 3).some((n) => n.some((d) => d?.date.endsWith('-01'))))) {
          body += text(x.toFixed(1), top - 9, month.format(new Date(first.date)), 'body', phone ? 12 : 13, 'mut')
          last = i
        }
        body += `<g class="wk" style="animation-delay:${((i / data.length) * T * 0.8).toFixed(2)}s">` + week.map((d, n) => d ? `<rect x="${x.toFixed(1)}" y="${(top + n * pitch).toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="2.4" ${d.level ? `fill="var(--sig)" fill-opacity="${SHADE[d.level]}"` : 'fill="var(--line)" fill-opacity=".55"'}/>` : '').join('') + '</g>'
      })
      if (!phone) for (const [n, l] of [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']]) body += text(pad, (top + n * pitch + cell * 0.86).toFixed(1), l, 'body', 12, 'mut')

      const totals = data.map((week) => week.reduce((n, d) => n + (d?.count ?? 0), 0))
      const max = Math.max(...totals, 1)
      const steps = data.length * 24
      const pts = Array.from({ length: steps + 1 }, (_, i) => {
        const u = i / 24
        const k = Math.min(data.length - 1, Math.floor(u))
        const a = totals[k] ? 0.1 + 0.9 * Math.sqrt(totals[k] / max) : 0.02
        return `${(left + u * pitch - pitch * 0.1).toFixed(1)},${(base - beat(u - k) * a * amp).toFixed(1)}`
      })
      const d = `M${pts.join('L')}`
      body += `<path d="${d}" fill="none" stroke="var(--hair)" stroke-width="1.5" stroke-linejoin="round"/><path class="run" pathLength="100" d="${d}" fill="none" stroke="var(--sig)" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>`

      const foot = h - 20
      body += text(left, foot, phone ? 'Last 6 months' : 'One beat per week', 'body', 13, 'mut')
      const key = w - pad - 5 * 15 - 34
      body += text(key - 8, foot, 'Less', 'body', 13, 'mut', 'text-anchor="end"') + SHADE.map((o, i) => `<rect x="${key + i * 15}" y="${foot - 10}" width="11.5" height="11.5" rx="2.4" ${o ? `fill="var(--sig)" fill-opacity="${o}"` : 'fill="var(--line)" fill-opacity=".55"'}/>`).join('') + text(w - pad, foot, 'More', 'body', 13, 'mut', 'text-anchor="end"')

      // The copper beat and the wave through the calendar travel together.
      const css = `.wk{animation:wk ${T}s ease-in-out infinite}@keyframes wk{0%,14%,100%{opacity:1}5%{opacity:.35}}.run{stroke-dasharray:9 109;animation:run ${T}s linear infinite}@keyframes run{0%{stroke-dashoffset:9}80%,100%{stroke-dashoffset:-100}}`
      save(`activity${phone ? '-phone' : ''}-${theme}.svg`, svg({ w, h, theme, label: `${fmt(total)} commits and contributions on GitHub since ${SINCE}, ${fmt(year)} of them in the last year`, css, body, fonts: ['display', 'body'] }))
    }
  console.log(`activity: ${total} all time, ${year} in the last year, ${weeks.length} weeks`)
}

// One source being down must not stop the other; the old images simply stay.
const results = await Promise.allSettled([posts(), activity()])
const failed = results.filter((r) => r.status === 'rejected')
failed.forEach((r) => console.error(`::warning::${r.reason.message}`))
if (failed.length === results.length) process.exit(1)
