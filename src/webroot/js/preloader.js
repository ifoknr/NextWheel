import { exec, fullScreen } from './kernelsu.js'
import { kitInit } from '../kit/kit.js'
import tool from '../tool.js'
import { watchLtrRuns } from './bidi.js'

/* INFO: Restore text direction for RTL languages on startup, not only on language change.
           Vietnamese uses Roboto, which has its tone marks. */
const savedLanguage = localStorage.getItem('/TreatWheel/language') || 'en_US'
document.getElementById('main_html').setAttribute('dir', /^(ar|fa|he|ur)_/.test(savedLanguage) ? 'rtl' : 'ltr')
document.getElementById('main_html').setAttribute('data-font', /^vi_/.test(savedLanguage) ? 'roboto' : '')
document.getElementById('main_html').setAttribute('lang', savedLanguage.replace('_', '-'))

/* INFO: Theme (13 palettes x light/dark/AMOLED/system), background, stickers and icons
           all come from the shared design kit. */
kitInit(tool)
watchLtrRuns()

let ConfigState = {}
try {
  ConfigState = JSON.parse(localStorage.getItem('/TreatWheel/webui_config') || '{}')
} catch {}

if (!ConfigState.disableFullscreen) fullScreen(true)

/* INFO: Any element with a credit-link attribute opens that page in the browser. The
           WebView cannot follow external links itself, so Android is asked to. */
document.addEventListener('click', async (event) => {
  const getLink = event.target.closest('[credit-link]')?.getAttribute('credit-link')
  if (!getLink || typeof getLink !== 'string') return;

  const openInWebView = () => window.open(`https://${getLink}`, '_blank', 'toolbar=0,location=0,menubar=0')

  const result = await exec(`am start -a android.intent.action.VIEW -d https://${getLink}`).catch(() => null)
  if (!result || result.errno !== 0) openInWebView()
}, false)
