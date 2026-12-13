/* INFO: NextWheel helpers shared by the pages: shell access, the state file, protections,
           root detection and small UI utilities. */

import { exec, toast } from './kernelsu.js'
import { kitConfirm, kitHaptic } from '../kit/kit.js'

export const MODDIR = '/data/adb/modules/treat_wheel'
export const DATA_DIR = '/data/adb/treat_wheel'
export const STATE_FILE = `${DATA_DIR}/state`
export const STATUS_FILE = `${DATA_DIR}/status`

/* INFO: The 9 protections. `flag` is the state-file key that turns the protection OFF
           (the file format is unchanged: only `<flag>=true` lines are written).
           `item` is the Home string key, `action` the Actions string key, `tag` an
           optional flag chip, and `magiskOnly` marks the denylist inversion. */
export const PROTECTIONS = [
  { item: 'mapsHiding', action: 'mapsHiding', flag: 'disable_maps_hiding', icon: 'layers', tag: 'futile' },
  { item: 'zygoteMountInfoLeakFixing', action: 'zygoteMountInfoLeakFixing', flag: 'disable_zygote_mountinfo_leak_fixing', icon: 'shield' },
  { item: 'fridaTracesHiding', action: 'fridaTracesHiding', flag: 'disable_frida_traces_hiding', icon: 'search', tag: 'experimental' },
  { item: 'customFontLoading', action: 'customFontLoading', flag: 'disable_custom_font_loading', icon: 'type' },
  { item: 'moduleLoadingTracesHiding', action: 'moduleLoadingTracesHiding', flag: 'disable_module_loading_traces_hiding', icon: 'puzzle' },
  { item: 'gsiHiding', action: 'gsiTraceHiding', flag: 'disable_gsi_hiding', icon: 'smartphone', tag: 'futile' },
  { item: 'revancedMountsUmount', action: 'ReVancedModuleMountsHiding', flag: 'disable_revanced_mounts_umount', icon: 'folder' },
  { item: 'denylistLogicInversion', action: 'denylistLogicInversion', flag: 'disable_denylist_logic_inversion', icon: 'users', magiskOnly: true },
  { item: 'propSpoofing', action: 'propSpoofing', flag: 'disable_prop_spoofing', icon: 'eye-off', tag: 'futile' }
]

/* INFO: The order the state file has always been written in. */
const STATE_KEYS = [
  'ignoring',
  'disable_prop_spoofing',
  'disable_gsi_hiding',
  'disable_zygote_mountinfo_leak_fixing',
  'disable_maps_hiding',
  'disable_revanced_mounts_umount',
  'disable_custom_font_loading',
  'disable_denylist_logic_inversion',
  'disable_module_loading_traces_hiding',
  'disable_frida_traces_hiding'
]

export function escapeHTML(value) {
  if (value === undefined || value === null) return ''

  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/* INFO: "{name}" and "%s" placeholders. */
export function fill(template, values = {}) {
  return String(template || '').replace(/\{(\w+)\}/g, (_, key) => (values[key] !== undefined ? values[key] : ''))
}

export async function run(command) {
  try {
    const result = await exec(command)

    return { ok: result.errno === 0, errno: result.errno, stdout: result.stdout || '', stderr: result.stderr || '' }
  } catch (error) {
    return { ok: false, errno: -1, stdout: '', stderr: String(error) }
  }
}

export async function fileExists(path) {
  return (await run(`stat "${path}"`)).ok
}

/* INFO: ok is false when the state file could not be read. An empty file with ok=true is
           the valid "every protection on" case; a failed read must not look like that. */
export async function readState() {
  const result = await run(`cat ${STATE_FILE}`)
  const flags = {}
  if (!result.ok) return { flags, ok: false }

  result.stdout.split('\n').forEach((line) => {
    const idx = line.indexOf('=')
    if (idx === -1) return

    flags[line.slice(0, idx).trim()] = line.slice(idx + 1).trim() === 'true'
  })

  return { flags, ok: true }
}

/* INFO: Same file as always: only the flags that are set, one `key=true` line each, then
           description.sh refreshes the module description in the root manager. Changing
           a protection (not the ignore switch) also clears a stale "crashed" status. */
export function writeState(flags, { clearCrash = false } = {}) {
  let state = ''
  for (const key of STATE_KEYS) if (flags[key] === true) state += `${key}=true\n`

  const reset = clearCrash ? `grep -q crashed ${STATUS_FILE} && rm -f ${STATUS_FILE}; ` : ''

  return run(`${reset}echo "${state}" > ${STATE_FILE}; sh ${MODDIR}/description.sh`)
}

/* INFO: NextWheel's own module.prop is read once at start and shared (page subtitles and
           Home); getEnv(true) reads it again. */
let ownPropPromise = null
export function getModuleProp(path = `${MODDIR}/module.prop`, { fresh = false } = {}) {
  if (path !== `${MODDIR}/module.prop`) return readModuleProp(path)
  if (!ownPropPromise || fresh) ownPropPromise = readModuleProp(path)

  return ownPropPromise
}

async function readModuleProp(path) {
  const result = await run(`cat ${path}`)
  const prop = {}
  if (!result.ok) return prop

  result.stdout.split('\n').forEach((line) => {
    const idx = line.indexOf('=')
    if (idx > 0) prop[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  })

  return prop
}

/* INFO: KernelSU, APatch or Magisk, 'Multiple', or false. Read once and shared, so Actions
           knows the root even when Home has not finished loading. */
let rootImplPromise = null
export function getRootImpl() {
  if (!rootImplPromise) rootImplPromise = detectRootImpl()

  return rootImplPromise
}

async function detectRootImpl() {
  const providers = { KSU: false, APatch: false, Magisk: false }

  /* INFO: The probes are independent, so they run at the same time (one round trip to the
             root shell instead of eight). The result is the same as checking them in turn. */
  const magiskFiles = [ '/sbin/magisk32', '/sbin/magisk64', '/sbin/magisk', '/debug_ramdisk/magisk32', '/debug_ramdisk/magisk64', '/debug_ramdisk/magisk' ]
  const [ ksuVersion, apd, ...magisk ] = await Promise.all([
    run('/data/adb/ksud debug version'),
    run('/data/adb/apd --help'),
    ...magiskFiles.map((file) => run(`${file} -V`))
  ])

  if (ksuVersion.ok && ksuVersion.stdout !== 'Kernel Version: 0') providers.KSU = true
  if (apd.ok) providers.APatch = true
  if (magisk.some((result) => result.ok)) providers.Magisk = true

  if (providers.KSU + providers.APatch + providers.Magisk > 1) return 'Multiple'
  if (providers.KSU) return 'KernelSU'
  if (providers.APatch) return 'APatch'
  if (providers.Magisk) return 'Magisk'

  return false
}

export async function copyText(text, successMessage = 'Copied') {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()

    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {}

    area.remove()

    if (!copied) {
      /* INFO: Last resort, as before: show the text so it can still be read. */
      toast(text)

      return false
    }
  }

  toast(successMessage)

  return true
}

export function haptic(ms = 8) {
  kitHaptic(ms)
}

export function confirmDialog(options) {
  return kitConfirm(options)
}

/* INFO: Runs task every interval while isActive() and the WebUI is visible. Returns a stop
           function. */
export function startPolling(task, isActive, interval = 4000) {
  let stopped = false
  let timer = null

  const tick = async () => {
    if (stopped) return
    if (!isActive()) {
      stopped = true

      return
    }

    if (!document.hidden) {
      try {
        await task()
      } catch (error) {
        console.error('Polling task failed:', error)
      }
    }

    if (!stopped) timer = setTimeout(tick, interval)
  }

  timer = setTimeout(tick, interval)

  return () => {
    stopped = true
    clearTimeout(timer)
  }
}

export function timeAgo(date, strings) {
  const seconds = Math.max(0, Math.round((Date.now() - date) / 1000))
  if (seconds < 5) return strings?.justNow || 'just now'

  return (strings?.secondsAgo || '{n} ago').replace('{n}', seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m`)
}

async function getprop(prop) {
  const result = await run(`getprop ${prop}`)

  return result.ok ? result.stdout.trim() : ''
}

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}

async function getDevice() {
  /* INFO: All read at once; the fallbacks keep their order (market name, then vendor
             market name; manufacturer, then brand). */
  const [ rel, sdk, abi, model, market, vendorMarket, manufacturer, brandProp, kernel ] = await Promise.all([
    getprop('ro.build.version.release'),
    getprop('ro.build.version.sdk'),
    getprop('ro.product.cpu.abi'),
    getprop('ro.product.model'),
    getprop('ro.product.marketname'),
    getprop('ro.product.vendor.marketname'),
    getprop('ro.product.manufacturer'),
    getprop('ro.product.brand'),
    run('uname -r')
  ])
  const marketName = market || vendorMarket
  const brand = manufacturer || brandProp

  return {
    model: marketName || [ brand ? capitalize(brand) : '', model ].filter(Boolean).join(' ') || '—',
    android: rel ? `${rel}${sdk ? ` · SDK ${sdk}` : ''}` : '—',
    kernel: kernel.ok ? kernel.stdout.trim().split(' ')[0] : '—',
    arch: abi || '—',
    bits: /64/.test(abi) ? '64-bit' : (abi ? '32-bit' : '—')
  }
}

/* INFO: KernelSU Next brands itself differently: when its manager is installed, say so. */
async function refineKsuLabel(label, nextCheck) {
  if (label !== 'KernelSU') return label

  const next = await (nextCheck || run('pm path com.rifsxd.ksunext 2>/dev/null'))

  return next.ok && next.stdout.trim() ? 'KernelSU Next' : label
}

/* INFO: NextZygisk is the host that loads NextWheel. */
async function getZygiskHostVersion() {
  const prop = await getModuleProp('/data/adb/modules/rezygisk/module.prop')
  if (!Object.keys(prop).length) return ''

  return prop.version ? `NextZygisk ${prop.version}` : 'NextZygisk'
}

async function getIncompatibleModules() {
  const found = []
  const check = async (id) => (await Promise.all([ fileExists(`/data/adb/modules/${id}`), fileExists(`/data/adb/modules_update/${id}`) ])).some(Boolean)
  const [ assistant, nohello ] = await Promise.all([ check('zygisk_assistant'), check('nohello') ])

  if (assistant) found.push('Zygisk Assistant')
  if (nohello) found.push('NoHello')

  return found
}

/* INFO: Facts that do not change while the WebUI is open, read once and shared by the
           pages. `reload` reads them again (Home refresh button). */
let envPromise = null
export function getEnv(reload = false) {
  if (!envPromise || reload) {
    const fresh = reload && envPromise !== null
    envPromise = (async () => {
      /* INFO: Every read is independent, so they all go out at once. The KernelSU Next
                 check starts with them and is only used when the root is KernelSU. */
      const nextCheck = run('pm path com.rifsxd.ksunext 2>/dev/null')
      const [ prop, rootImplRaw, zygiskHost, device, disabled, incompatible ] = await Promise.all([
        getModuleProp(undefined, { fresh }),
        getRootImpl(),
        getZygiskHostVersion(),
        getDevice(),
        fileExists(`${MODDIR}/disable`),
        getIncompatibleModules()
      ])

      return {
        version: prop.version || '???',
        zygiskHost,
        rootImplRaw,
        rootImpl: rootImplRaw && rootImplRaw !== 'Multiple' ? await refineKsuLabel(rootImplRaw, nextCheck) : rootImplRaw,
        device,
        disabled,
        incompatible
      }
    })()
  }

  return envPromise
}

export function rootLabel(env, strings) {
  if (!env.rootImpl) return strings?.unknown || 'Unknown'
  if (env.rootImpl === 'Multiple') return strings?.rootImpls?.multiple || 'Multiple'

  return env.rootImpl
}

/* INFO: Device uptime since boot. NextWheel starts hiding at boot, so this is also how long
           the environment has been protected. */
export async function getUptime(strings) {
  const result = await run('cat /proc/uptime')
  if (!result.ok) return null

  const secs = parseFloat(result.stdout.trim().split(' ')[0])
  if (!isFinite(secs)) return null

  const d = Math.floor(secs / 86400)
  const h = Math.floor((secs % 86400) / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const u = strings?.dash || {}
  const uD = u.unitDay || 'd', uH = u.unitHour || 'h', uM = u.unitMin || 'm'

  if (d > 0) return `${d}${uD} ${h}${uH}`
  if (h > 0) return `${h}${uH}`

  return `${m}${uM}`
}

/* INFO: NextWheel only runs inside apps NextZygisk injects into. If its monitor, daemon or
           Zygote injection stops, new apps are left unhidden while the last status file
           still reads "hiding", so ask NextZygisk through the state.json it publishes. It
           can also be told to skip the root unmount, which leaves root mounts visible. */
export async function readZygiskHealth() {
  /* INFO: known: state.json was read. loaded: NextZygisk loaded NextWheel at boot. */
  const health = { down: false, reason: '', umountOff: false, known: false, loaded: false, present: false }

  const [ umountOff, present, result ] = await Promise.all([
    fileExists('/data/adb/nextzygisk/umount_disabled'),
    fileExists('/data/adb/modules/rezygisk'),
    run('cat /data/adb/rezygisk/state.json')
  ])
  health.umountOff = umountOff
  health.present = present

  if (!result.ok || !result.stdout) return health

  let state
  try { state = JSON.parse(result.stdout) } catch { return health }
  health.known = true

  /* INFO: monitor.state is the tracer's enum, where 0 is TRACING. */
  if (state.monitor && String(state.monitor.state) !== '0') {
    health.down = true
    if (state.monitor.reason) health.reason = state.monitor.reason
  }

  for (const daemon of Object.values(state.rezygiskd || {})) {
    if (Array.isArray(daemon.modules) && daemon.modules.includes('treat_wheel')) health.loaded = true

    if (Number(daemon.state) !== 0) continue

    health.down = true
    if (!health.reason && daemon.reason) health.reason = daemon.reason
  }

  for (const injected of Object.values(state.zygote || {})) {
    if (Number(injected) === 0) health.down = true
  }

  return health
}

/* INFO: NextSUSFS publishes its state in a status file. */
export async function readSusfs() {
  const [ present, status ] = await Promise.all([ fileExists('/data/adb/modules/nextsusfs'), run('cat /data/adb/nextsusfs/status') ])
  if (!present) return { present: false, working: false }

  return { present: true, working: status.ok && status.stdout.trim() === 'working' }
}
