/* INFO: Tools shared by the Actions page and the Home quick tools (wide screens). `strings`
           are the Home page strings, which hold the tools texts in every language. */

import { loadPage } from './pages/pageLoader.js'
import { whichCurrentPage } from './pages/navbar.js'
import { toast } from './kernelsu.js'
import { kitIcon } from '../kit/kit.js'
import {
  DATA_DIR,
  STATE_FILE,
  confirmDialog,
  escapeHTML,
  getEnv,
  haptic,
  rootLabel,
  run
} from './nw.js'

const TOOLS = [
  { id: 'liveLogs', desc: 'liveLogsDesc', iconName: 'terminal' },
  { id: 'export', desc: 'exportDesc', iconName: 'download' },
  { id: 'denylist', desc: 'denylistDesc', iconName: 'users' },
  { id: 'softReboot', desc: 'softRebootDesc', iconName: 'rotate-ccw', danger: true }
]

/* INFO: The managers that own the denylist, in the order they are looked for. */
const ROOT_MANAGERS = [ 'com.rifsxd.ksunext', 'me.weishu.kernelsu', 'me.bmax.apatch', 'com.topjohnwu.magisk' ]

/* INFO: Rows for a .kit-list. */
export function toolsHTML(strings) {
  return TOOLS.map((tool) => `
    <button type="button" class="kit-row" data-tool="${tool.id}">
      <span class="kit-ibox ${tool.danger ? 'is-err' : ''}">${kitIcon(tool.iconName)}</span>
      <span class="kit-row-body">
        <span class="kit-row-title">${escapeHTML(strings.tools[tool.id])}</span>
        <span class="kit-row-desc">${escapeHTML(strings.tools[tool.desc])}</span>
      </span>
      ${kitIcon('chevron-right', 18, 'kit-chev')}
    </button>
  `).join('')
}

/* INFO: Plain text report: written to the module data dir (as before) and copied to the
           clipboard. */
async function exportDiagnostics(strings) {
  const env = await getEnv()
  const out = `${DATA_DIR}/diagnostics.txt`
  const state = await run(`cat ${STATE_FILE} 2>/dev/null`)
  const report =
    'NextWheel diagnostics\n' +
    `Version: ${env.version}\n` +
    `Zygisk host: ${env.zygiskHost}\n` +
    `Root: ${rootLabel(env, strings)}\n` +
    `Model: ${env.device.model}\n` +
    `Android: ${env.device.android}\n` +
    `Kernel: ${env.device.kernel}\n` +
    `ABI: ${env.device.arch}\n` +
    `--- state ---\n${state.ok ? state.stdout : '(none)'}`

  /* INFO: base64, not a heredoc: a report line that read like the heredoc end marker
             would end it early and the shell would run the lines after it. */
  await run(`echo '${btoa(unescape(encodeURIComponent(report + '\n')))}' | base64 -d > ${out}`)
  try { await navigator.clipboard.writeText(report) } catch {}

  toast(strings.tools.savedTo.replace('%s', out))
}

/* INFO: NextWheel does not own the denylist, the root manager does. Open whichever manager
           is installed so the list can be edited there, and say so. */
async function openDenylist(strings) {
  for (const pkg of ROOT_MANAGERS) {
    const has = await run(`pm path ${pkg} 2>/dev/null`)
    if (has.ok && has.stdout.trim()) {
      await run(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; echo done`)

      break
    }
  }

  toast(strings.tools.denylistHint)
}

export async function runTool(tool, strings) {
  haptic()

  switch (tool) {
    case 'liveLogs': {
      /* INFO: Mini pages belong to their parent page, so open it first (when used from Home). */
      if (whichCurrentPage() !== 'actions') await loadPage('actions')

      loadPage('mini_actions_logs')

      break
    }
    case 'export': {
      await exportDiagnostics(strings)

      break
    }
    case 'denylist': {
      await openDenylist(strings)

      break
    }
    case 'softReboot': {
      /* INFO: Restarting Zygote closes every app, so it is never done on a single tap. */
      const ok = await confirmDialog({
        title: strings.tools.restartTitle,
        message: strings.tools.restartMessage,
        confirm: strings.tools.restartConfirm,
        cancel: strings.tools.cancel,
        danger: true,
        icon: 'rotate-ccw'
      })
      if (!ok) return

      toast(strings.tools.rebooting)
      await run('setprop ctl.restart zygote; setprop ctl.restart zygote_secondary')

      break
    }
  }
}

