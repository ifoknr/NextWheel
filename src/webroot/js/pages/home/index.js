import { whichCurrentPage } from '../navbar.js'
import { getStrings, loadPage } from '../pageLoader.js'
import utils from '../utils.js'
import { kitIcon } from '../../../kit/kit.js'
import { runTool, toolsHTML } from '../../tools.js'
import {
  PROTECTIONS,
  STATUS_FILE,
  copyText,
  escapeHTML,
  getEnv,
  getUptime,
  haptic,
  readState,
  readSusfs,
  readZygiskHealth,
  rootLabel,
  run,
  startPolling,
  timeAgo
} from '../../nw.js'

let env = null
let uptime = null
let lastUpdate = 0
let lastTitle = ''
let stopPolling = () => {}
let tickerTimer = null
let refreshing = false

function isActive() {
  return whichCurrentPage() === 'home'
}

const TONE_CLASS = { ok: '', warn: 'is-warn', err: 'is-err', muted: 'is-mute', '': 'is-mute' }

/* INFO: Values made only of digits and symbols read left to right; anything else is
           isolated with <bdi>, so "64-bit" or "6.1.118-android14" never get reordered. */
function badgeValue(value) {
  if (/^[\d\s/.,·:+%-]+$/.test(String(value))) return { dir: ' dir="ltr"', html: escapeHTML(value) }

  return { dir: '', html: `<bdi>${escapeHTML(value)}</bdi>` }
}

/* INFO: A description with no Arabic or Hebrew letters in it ("64-bit", a version) is
           isolated, or an RTL page shows it reordered as "bit-64". */
function hintHTML(hint) {
  const text = escapeHTML(hint)

  return /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(String(hint)) ? text : `<bdi>${text}</bdi>`
}

/* INFO: One list row: icon box, title, description and a status badge. */
function tile({ label, value, hint, tone, iconName }) {
  const iconTone = tone === 'err' ? 'is-err' : (tone === 'ok' || tone === 'warn') ? '' : 'is-mute'

  return `
    <div class="kit-row">
      <span class="kit-ibox ${iconTone}">${iconName ? kitIcon(iconName) : ''}</span>
      <span class="kit-row-body">
        <span class="kit-row-title">${escapeHTML(label)}</span>
        ${hint ? `<span class="kit-row-desc">${hintHTML(hint)}</span>` : ''}
      </span>
      ${value ? `<span class="kit-badge ${TONE_CLASS[tone || '']}"${badgeValue(value).dir}>${badgeValue(value).html}</span>` : ''}
    </div>
  `
}

/* INFO: Works out the overall state, first match wins: incompatible modules, module
           disabled, Zygisk down, status unknown, ignoring, crashed, root unmount off,
           then active. */
function overall(ctx, strings) {
  const { stateOk, ignoring, status, zygisk } = ctx
  const listSep = document.documentElement.getAttribute('dir') === 'rtl' ? '، ' : ', '

  if (env.incompatible.length > 0) {
    const names = env.incompatible.join(listSep)

    return {
      tone: 'err',
      title: strings.workingModes.incompatibleModules.replace('%s', names),
      banner: { tone: 'err', title: strings.dash.incompatibleTitle, body: names }
    }
  }

  if (env.disabled) return { tone: 'neutral', title: strings.workingModes.disabled }

  if (zygisk.down) {
    return {
      tone: 'err',
      title: strings.workingModes.zygiskDown,
      banner: { tone: 'err', title: strings.workingModes.zygiskDown, body: strings.dash.zygiskDownDesc, detail: zygisk.reason }
    }
  }

  /* INFO: No status file yet only means no app went through hiding since boot. When
             NextZygisk reports NextWheel loaded, that is not a problem. */
  if (!status.ok && !(zygisk.known && zygisk.loaded)) {
    return {
      tone: 'warn',
      title: strings.workingModes.unknown,
      banner: { tone: 'warn', title: strings.workingModes.unknown, body: strings.dash.unknownDesc }
    }
  }

  if (ignoring) return { tone: 'neutral', title: strings.workingModes.ignoring }

  if (status.stdout.trim() === 'crashed') {
    return {
      tone: 'err',
      title: strings.workingModes.crashed,
      banner: { tone: 'err', title: strings.workingModes.crashed, body: strings.dash.crashedDesc, action: 'actions' }
    }
  }

  if (zygisk.umountOff) {
    return {
      tone: 'warn',
      title: strings.workingModes.umountOff,
      banner: { tone: 'warn', title: strings.workingModes.umountOff, body: strings.dash.umountOffDesc }
    }
  }

  /* INFO: Turning protections off is a choice, not a fault: the status stays active. */
  return { tone: 'ok', title: strings.dash.titleActive, stateOk }
}

const HERO_ICON = { ok: 'circle-check', warn: 'alert', err: 'circle-x', neutral: 'pause' }
const HERO_STATUS = { ok: 'ok', warn: 'partial', err: 'down', neutral: 'unknown' }

function renderHero(state, counts, susfs, strings) {
  const hero = document.getElementById('home_hero')
  if (!hero) return

  hero.setAttribute('data-status', HERO_STATUS[state.tone])
  document.getElementById('home_status_title').innerHTML = `${kitIcon(HERO_ICON[state.tone], 22)}<span>${escapeHTML(state.title)}</span>`

  /* INFO: "7 of 9 protections active" while hiding; the module tagline otherwise (a banner
             below explains any problem). */
  const sub = document.getElementById('home_status_sub')
  sub.textContent = state.tone === 'ok' && counts.known
    ? strings.dash.heroActive.replace('%s', counts.active).replace('%s', counts.total)
    : strings.dash.subtitle

  const version = /^v/i.test(env.version) ? env.version : `v${env.version}`
  const chips = [
    `<span class="kit-hero-chip" dir="ltr" translate="no">${escapeHTML(version)}</span>`,
    `<span class="kit-hero-chip">${escapeHTML(strings.dash.via)}</span>`
  ]
  if (counts.known) chips.push(`<span class="kit-hero-chip"><b dir="ltr" class="kit-num">${counts.active}/${counts.total}</b><span>${escapeHTML(strings.dash.on)}</span></span>`)
  /* INFO: NextSUSFS installed: a plain chip when it works in the kernel, with a warning
             icon when the kernel has no SuSFS. */
  if (susfs.present) chips.push(`<span class="kit-hero-chip" translate="no">${susfs.working ? '' : kitIcon('alert', 14)}SuSFS</span>`)

  document.getElementById('home_status_chips').innerHTML = chips.join('')

  const stats = [
    [ strings.protections.title, counts.known ? `${counts.active}/${counts.total}` : null ],
    [ strings.dash.uptime, uptime ]
  ].filter(([ , value ]) => value)

  document.getElementById('home_hero_stats').innerHTML = stats.map(([ label, value ]) => `
    <span class="kit-hero-chip"><span>${escapeHTML(label)}</span><b dir="ltr" class="kit-num">${escapeHTML(value)}</b></span>
  `).join('')
}

function renderIssues(state) {
  const container = document.getElementById('home_issues')
  if (!container) return

  const issue = state.banner
  if (!issue) {
    container.innerHTML = ''

    return
  }

  /* INFO: The reason comes from NextZygisk in English: isolate it so it stays in one piece
             inside right-to-left text. */
  const detail = issue.detail ? ` <bdi dir="ltr">(${escapeHTML(issue.detail)})</bdi>` : ''
  const tag = issue.action ? 'button type="button"' : 'div'

  container.innerHTML = `
    <${tag} class="kit-banner kit-rim ${issue.tone === 'warn' ? 'is-warn' : ''}" ${issue.action ? `data-action="${issue.action}"` : ''}>
      ${kitIcon(issue.tone === 'warn' ? 'alert' : 'circle-x', 20)}
      <span style="flex: 1; min-width: 0;"><b>${escapeHTML(issue.title)}</b>${escapeHTML(issue.body)}${detail}</span>
      ${issue.action ? kitIcon('chevron-right', 18, 'kit-chev') : ''}
    </${issue.action ? 'button' : 'div'}>
  `
}

function renderStatus(state, ctx, strings) {
  const container = document.getElementById('home_status')
  if (!container) return

  const s = strings.status
  const { zygisk, paused } = ctx

  /* INFO: NextWheel */
  let nw = { value: s.active, hint: s.subActive, tone: 'ok' }
  if (state.tone === 'neutral') nw = { value: s.paused, hint: s.subPaused, tone: 'muted' }
  else if (state.tone === 'err') nw = { value: s.crashed, hint: s.subProblem, tone: 'err' }
  else if (state.tone === 'warn') nw = { value: s.active, hint: s.subProblem, tone: 'warn' }
  if (env.disabled) nw = { value: s.disabled, hint: s.subPaused, tone: 'muted' }

  /* INFO: NextZygisk host. "Loaded" whenever the host is present, as before. */
  const zy = zygisk.present
    ? { value: s.loaded, hint: s.subHostPresent, tone: zygisk.down ? 'warn' : 'ok' }
    : { value: s.notFound, hint: s.subHostMissing, tone: 'err' }

  /* INFO: Zygote injection */
  const injected = zygisk.present && !zygisk.down
  const zg = injected
    ? { value: s.injected, hint: env.device.bits, tone: 'ok' }
    : { value: s.notInjected, hint: s.subNotInjected, tone: zygisk.present ? 'err' : 'muted' }

  /* INFO: The denylist is a status, not a count: KernelSU has no command that lists it, so
             report whether NextWheel is enforcing hiding (Zygisk injected, not paused). */
  const enforcing = injected && !paused
  const dl = { value: enforcing ? s.active : (paused ? s.paused : s.notInjected), hint: s.subApps, tone: enforcing ? 'ok' : 'muted' }

  container.innerHTML = [
    tile({ label: s.nextwheel, iconName: 'shield', ...nw }),
    tile({ label: s.nextzygisk, iconName: 'layers', ...zy }),
    tile({ label: s.zygote, iconName: 'cpu', ...zg }),
    tile({ label: s.denylist, iconName: 'users', ...dl })
  ].join('')
}

/* INFO: Read only, one row per protection with its state. The switches live on Actions,
           so the two pages never disagree. The denylist inversion only exists on Magisk. */
function visibleProtections() {
  return PROTECTIONS.filter((protection) => !protection.magiskOnly || env.rootImplRaw === 'Magisk')
}

function countProtections(ctx) {
  const shown = visibleProtections()
  const active = shown.filter((protection) => ctx.flags[protection.flag] !== true).length

  return { known: ctx.stateOk, active: ctx.stateOk ? active : 0, total: shown.length }
}

function renderProtections(ctx, strings) {
  const container = document.getElementById('home_protections_list')
  if (!container) return

  const p = strings.protections

  container.innerHTML = visibleProtections().map((protection) => {
    let value = p.active
    let tone = 'ok'

    if (!ctx.stateOk) {
      value = strings.unknown
      tone = 'muted'
    } else if (ctx.flags[protection.flag] === true) {
      value = p.inactive
      tone = 'muted'
    } else if (ctx.paused) {
      value = p.paused
      tone = 'muted'
    }

    return tile({
      label: p.items[protection.item] || protection.item,
      hint: p.blurbs?.[protection.item],
      value,
      tone,
      iconName: protection.icon
    })
  }).join('')
}

function deviceRows(strings, title) {
  const d = strings.dash

  return [
    [ d.model, env.device.model, 'auto' ],
    [ d.android, env.device.android, 'ltr' ],
    [ d.kernel, env.device.kernel, 'ltr' ],
    [ d.root, rootLabel(env, strings), 'auto' ],
    /* INFO: "NextZygisk v1.0.0", without the build suffix, so the row stays on one line. */
    [ d.zygiskHost, env.zygiskHost ? env.zygiskHost.split(' ').slice(0, 2).join(' ') : '—', 'ltr' ],
    [ d.abi || d.architecture, env.device.arch, 'ltr' ],
    [ d.statusRow, title || '—', 'auto' ]
  ]
}

function renderDevice(strings) {
  const container = document.getElementById('home_device')
  if (!container || !env) return

  /* INFO: One aligned line per value; a tap copies the value. */
  container.innerHTML = deviceRows(strings, lastTitle).map(([ label, value, dir ]) => `
    <button type="button" class="kit-kv-row" data-copy="${escapeHTML(value)}" title="${escapeHTML(value)}">
      <span class="kit-kv-k">${escapeHTML(label)}</span>
      <span class="kit-kv-v"${dir === 'ltr' ? ' dir="ltr"' : ''} translate="no" title="${escapeHTML(value)}"><bdi>${escapeHTML(value)}</bdi></span>
    </button>
  `).join('')
}

function renderUpdated(strings) {
  const el = document.getElementById('home_updated')
  if (!el || !lastUpdate || !env) return

  const version = /^v/i.test(env.version) ? env.version : `v${env.version}`
  el.innerHTML = `<bdi dir="ltr">${escapeHTML(version)}</bdi> · ${escapeHTML(strings.updated.replace('{time}', timeAgo(lastUpdate, strings)))}`
}

async function refresh({ full = false } = {}) {
  if (refreshing) return
  refreshing = true

  const button = document.getElementById('home_refresh')
  if (button) button.classList.add('kit-spin')

  try {
    const strings = await getStrings('home')
    if (!strings) return

    /* INFO: Every read goes out at once; the first screen waits for one round trip. */
    const [ envRead, uptimeRead, stateRead, status, zygisk, susfs ] = await Promise.all([
      getEnv(full && env !== null),
      getUptime(strings),
      readState(),
      run(`cat ${STATUS_FILE}`),
      readZygiskHealth(),
      readSusfs()
    ])

    env = envRead
    uptime = uptimeRead

    if (!isActive()) return

    const ignoring = stateRead.flags.ignoring === true
    const ctx = {
      flags: stateRead.flags,
      stateOk: stateRead.ok,
      ignoring,
      paused: ignoring || env.disabled,
      status,
      zygisk
    }

    const state = overall(ctx, strings)
    const counts = countProtections(ctx)
    lastTitle = state.title

    renderHero(state, counts, susfs, strings)
    renderIssues(state)
    renderStatus(state, ctx, strings)
    renderProtections(ctx, strings)
    renderDevice(strings)

    lastUpdate = Date.now()
    renderUpdated(strings)
  } finally {
    refreshing = false

    const btn = document.getElementById('home_refresh')
    if (btn) setTimeout(() => btn.classList.remove('kit-spin'), 300)
  }
}

export async function loadOnce() {

}

export async function loadOnceView() {
  try {
    await refresh({ full: true })
  } finally {
    /* INFO: This hides the throbber screen, also when the first read failed. */
    document.getElementById('loading_screen').style.display = 'none'
  }
}

export async function onceViewAfterUpdate() {
  await refresh()
}

export async function load() {
  const strings = await getStrings('home')
  if (!strings) return

  const refreshButton = document.getElementById('home_refresh')
  refreshButton.innerHTML = kitIcon('refresh-ccw', 20)
  utils.addListener(refreshButton, 'click', () => {
    haptic()
    refresh({ full: true })
  })

  utils.addListener(document.getElementById('home_protections'), 'click', () => {
    haptic()
    loadPage('actions')
  })

  utils.addListener(document.getElementById('home_manage'), 'click', () => {
    haptic()
    loadPage('actions')
  })

  utils.addListener(document.getElementById('home_logs'), 'click', () => runTool('liveLogs', strings))

  utils.addListener(document.getElementById('home_issues'), 'click', (event) => {
    const target = event.target.closest('[data-action]')
    if (!target) return

    haptic()
    loadPage(target.getAttribute('data-action'))
  })

  /* INFO: Quick tools, only visible on wide screens. */
  document.getElementById('home_tools').innerHTML = toolsHTML(strings)
  utils.addListener(document.getElementById('home_tools'), 'click', (event) => {
    const tool = event.target.closest('[data-tool]')?.getAttribute('data-tool')
    if (tool) runTool(tool, strings)
  })

  utils.addListener(document.getElementById('home_device'), 'click', (event) => {
    const value = event.target.closest('[data-copy]')?.getAttribute('data-copy')
    if (value) copyText(value, strings.dash.copied)
  })

  /* INFO: The whole Device card, in the same plain format as before. */
  utils.addListener(document.getElementById('home_copy_device'), 'click', () => {
    if (!env) return

    const d = strings.dash
    const text = `NextWheel ${env.version}\n` +
      `${d.model}: ${env.device.model}\n` +
      `${d.android}: ${env.device.android}\n` +
      `${d.kernel}: ${env.device.kernel}\n` +
      `${d.root}: ${rootLabel(env, strings)}\n` +
      `${d.zygiskHost}: ${env.zygiskHost}\n` +
      `ABI: ${env.device.arch}`

    copyText(text, d.copied)
  })

  /* INFO: Re-render quickly when coming back to the page, then keep it live (every 4 s). */
  if (lastUpdate && Date.now() - lastUpdate > 1500) refresh()

  stopPolling()
  stopPolling = startPolling(() => refresh(), isActive, 4000)

  clearInterval(tickerTimer)
  tickerTimer = setInterval(() => {
    if (!isActive()) return clearInterval(tickerTimer)

    renderUpdated(strings)
  }, 1000)
}
