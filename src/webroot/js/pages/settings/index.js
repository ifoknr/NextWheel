import { getStrings, reloadPage, setLanguage } from '../pageLoader.js'
import utils from '../utils.js'
import { fullScreen } from '../../kernelsu.js'
import { kitGetMode, kitLanguageSheet, kitSetMode, kitThemePicker } from '../../../kit/kit.js'
import { escapeHTML, haptic } from '../../nw.js'

const CONFIG_KEY = '/TreatWheel/webui_config'
const LANGUAGE_KEY = '/TreatWheel/language'

/* INFO: Every language shipped in lang/. Each file names itself (langName). */
const LANGUAGES = [ 'ar_EG', 'de_DE', 'en_US', 'es_US', 'pl_PL', 'pt_BR', 'ru_RU', 'tr_TR', 'uk_UA', 'vi_VI', 'zh_CN' ]

let languageNames = null
function getLanguageNames() {
  if (!languageNames) {
    languageNames = Promise.all(LANGUAGES.map((code) => fetch(`lang/${code}.json`)
      .then((response) => response.json())
      .then((data) => ({ code, name: data.langName || code }))
      .catch(() => null)))
      .then((list) => list.filter(Boolean))
  }

  return languageNames
}

function currentLanguage() {
  return localStorage.getItem(LANGUAGE_KEY) || 'en_US'
}

function renderMode() {
  const current = kitGetMode()

  document.querySelectorAll('#nw_mode [data-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', button.getAttribute('data-mode') === current ? 'true' : 'false')
  })
}

async function renderLanguageName() {
  const el = document.getElementById('nw_lang_name')
  if (!el) return

  const code = currentLanguage()
  const found = (await getLanguageNames()).find((lang) => lang.code === code)
  el.innerHTML = `<bdi>${escapeHTML(found ? found.name : code)}</bdi>`
}

/* INFO: Right-to-left for Arabic, Persian, Hebrew and Urdu; Roboto for Vietnamese. */
function applyLanguage(code) {
  const html = document.getElementById('main_html')
  html.setAttribute('dir', /^(ar|fa|he|ur)_/.test(code) ? 'rtl' : 'ltr')
  html.setAttribute('data-font', /^vi_/.test(code) ? 'roboto' : '')
  html.setAttribute('lang', code.replace('_', '-'))
}

function readConfig() {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}')
  } catch {
    return {}
  }
}

export async function loadOnce() {

}

export async function loadOnceView() {

}

export async function onceViewAfterUpdate() {

}

export async function load() {
  const strings = await getStrings('settings')
  if (!strings) return

  /* INFO: Mode (system, light, dark, black) and the 13 color themes, applied at once and
             remembered. */
  renderMode()
  utils.addListener(document.getElementById('nw_mode'), 'click', (event) => {
    const mode = event.target.closest('[data-mode]')?.getAttribute('data-mode')
    if (!mode) return

    haptic()
    kitSetMode(mode)
    renderMode()
  })

  /* INFO: The header toggle changes the mode too: keep the segmented control in sync. */
  utils.addListener(window, 'kit:theme', () => renderMode())

  kitThemePicker(document.getElementById('nw_theme_picker'), strings.colors)

  renderLanguageName()
  utils.addListener(document.getElementById('lang_page_toggle'), 'click', async () => {
    haptic()

    const languageStrings = await getStrings('mini_settings_language')
    const code = await kitLanguageSheet({
      title: languageStrings?.title || strings.language.title,
      closeLabel: strings.close,
      languages: await getLanguageNames(),
      current: currentLanguage()
    })
    if (!code || code === currentLanguage()) return

    setLanguage(code)
    applyLanguage(code)
    reloadPage()
  })

  const config = readConfig()
  const fullscreenSwitch = document.getElementById('tw_webui_fullscreen_switch')
  /* INFO: The switch disables fullscreen; the saved setting decides, in both directions. */
  fullscreenSwitch.checked = !!config.disableFullscreen

  utils.addListener(fullscreenSwitch, 'change', () => {
    haptic()

    const next = { ...readConfig(), disableFullscreen: fullscreenSwitch.checked }
    localStorage.setItem(CONFIG_KEY, JSON.stringify(next))

    fullScreen(!next.disableFullscreen)
  })
}
