import utils from '../utils.js'
import { whichCurrentPage } from '../navbar.js'
import { getStrings } from '../pageLoader.js'
import { toast } from '../../kernelsu.js'
import { runTool, toolsHTML } from '../../tools.js'
import { PROTECTIONS, escapeHTML, getEnv, getRootImpl, haptic, readState, rootLabel, writeState } from '../../nw.js'

/* INFO: The order the switches have always had on this page. */
const ORDER = [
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

const ITEMS = ORDER.map((flag) => PROTECTIONS.find((protection) => protection.flag === flag))

/* INFO: In-memory copy of the state file; re-read every time the page is shown, so a change
           made elsewhere (another WebUI, the action button) is never overwritten. */
let flags = {}
let stateOk = false
let rootImpl = null
let env = null
let busy = false

function switchId(flag) {
  return `nw_sw_${flag}`
}

function rowsHTML(strings) {
  return ITEMS.map((item) => {
    const label = strings.on?.[item.action] || {}
    const tags = []
    if (item.tag) tags.push(`<span class="kit-tag is-mute">${escapeHTML(strings.flags[item.tag])}</span>`)
    if (item.magiskOnly) tags.push(`<span class="kit-tag nw_magisk_tag" hidden>${escapeHTML(strings.magiskOnly)}</span>`)

    return `
      <label class="kit-row nw_sw_row" data-flag="${item.flag}">
        <span class="kit-ibox" data-kit-icon="${item.icon}"></span>
        <span class="kit-row-body">
          <span class="kit-row-title">${tags.join('')}${escapeHTML(label.title)}</span>
          <span class="kit-row-desc">${escapeHTML(label.description)}</span>
          ${item.magiskOnly ? '<span class="kit-row-desc nw_magisk_hint" hidden></span>' : ''}
        </span>
        <span class="kit-switch">
          <input id="${switchId(item.flag)}" type="checkbox" role="switch">
          <span class="kit-switch-track"><span class="kit-switch-thumb" data-kit-icon="check" data-kit-size="12"></span></span>
        </span>
      </label>
    `
  }).join('')
}

/* INFO: Reflects `flags` on the switches. Ignore mode locks every protection. The
           denylist inversion is Magisk only: on any other root its switch shows the saved
           value read only, instead of locking itself after one tap as it used to. */
function paint(strings) {
  const rootName = env ? rootLabel(env, strings) : (rootImpl || strings.unknown)
  const ignoring = flags.ignoring === true

  const ignore = document.getElementById('tw_ignore_switch')
  if (ignore) {
    ignore.checked = ignoring
    ignore.disabled = !stateOk
  }

  const ignoreIcon = document.getElementById('actions_ignore_icon')
  if (ignoreIcon) ignoreIcon.className = `kit-ibox ${ignoring ? 'is-warn' : 'is-mute'}`

  const banner = document.getElementById('actions_ignoring')
  if (banner) banner.hidden = !ignoring

  const error = document.getElementById('actions_state_error')
  if (error) error.hidden = stateOk

  for (const item of ITEMS) {
    const input = document.getElementById(switchId(item.flag))
    if (!input) continue

    const row = input.closest('.nw_sw_row')
    const magiskLocked = item.magiskOnly && rootImpl !== 'Magisk'

    input.checked = flags[item.flag] !== true
    input.disabled = !stateOk || ignoring || magiskLocked
    row.classList.toggle('is-locked', input.disabled)

    if (item.magiskOnly) {
      row.querySelector('.nw_magisk_tag').hidden = !magiskLocked

      const hint = row.querySelector('.nw_magisk_hint')
      hint.hidden = !magiskLocked
      hint.innerHTML = magiskLocked ? escapeHTML(strings.magiskOnlyHint).replace('{root}', `<bdi>${escapeHTML(rootName)}</bdi>`) : ''
    }
  }
}

async function readAndPaint(strings) {
  const result = await readState()
  flags = result.flags
  stateOk = result.ok

  if (!stateOk) toast(strings.stateError)

  if (whichCurrentPage() === 'actions') paint(strings)
}

async function save(strings, clearCrash) {
  busy = true

  try {
    const result = await writeState(flags, { clearCrash })
    if (!result.ok) toast(strings.saveError)
  } finally {
    busy = false
  }
}

export async function loadOnce() {
  rootImpl = await getRootImpl()
}

export async function loadOnceView() {
  const strings = await getStrings('actions')
  if (!strings) return

  document.getElementById('actions_protections').innerHTML = rowsHTML(strings)

  const homeStrings = await getStrings('home')
  if (homeStrings) document.getElementById('actions_tools').innerHTML = toolsHTML(homeStrings)
}

export async function onceViewAfterUpdate() {
  const strings = await getStrings('actions')
  if (!strings) return

  document.getElementById('actions_protections').innerHTML = rowsHTML(strings)

  const homeStrings = await getStrings('home')
  if (homeStrings) document.getElementById('actions_tools').innerHTML = toolsHTML(homeStrings)
}

export async function load() {
  const strings = await getStrings('actions')
  const homeStrings = await getStrings('home')
  if (!strings || !homeStrings) return

  /* INFO: loadOnceView is not awaited by the page loader: build the rows here if needed. */
  if (!document.getElementById(switchId(ITEMS[0].flag))) document.getElementById('actions_protections').innerHTML = rowsHTML(strings)
  if (!document.querySelector('#actions_tools [data-tool]')) document.getElementById('actions_tools').innerHTML = toolsHTML(homeStrings)

  rootImpl = await getRootImpl()
  env = await getEnv()
  paint(strings)
  readAndPaint(strings)

  utils.addListener(document.getElementById('tw_ignore_switch'), 'change', async (event) => {
    if (busy) {
      event.target.checked = flags.ignoring === true

      return
    }

    haptic()
    flags.ignoring = event.target.checked
    paint(strings)

    await save(strings, false)
  })

  utils.addListener(document.getElementById('actions_protections'), 'change', async (event) => {
    const input = event.target.closest('input[role="switch"]')
    const flag = input?.closest('[data-flag]')?.getAttribute('data-flag')
    if (!flag) return

    if (busy) {
      input.checked = flags[flag] !== true

      return
    }

    haptic()
    /* INFO: On = protection enabled = disable flag absent. */
    flags[flag] = !input.checked
    paint(strings)

    /* INFO: Changing a protection also clears a stale "crashed" status, as before. */
    await save(strings, true)
  })

  utils.addListener(document.getElementById('actions_tools'), 'click', (event) => {
    const tool = event.target.closest('[data-tool]')?.getAttribute('data-tool')
    if (tool) runTool(tool, homeStrings)
  })
}

