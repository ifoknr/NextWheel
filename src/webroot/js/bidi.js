/* INFO: Arabic (and other RTL) strings carry Latin runs such as /proc/self/maps, Magisk
           Kitsune or (uid ≥ 10000). Inside an RTL paragraph the bidi algorithm moves their
           slashes, dots and brackets to the wrong end. In RTL this wraps each such run in
           <bdi dir="ltr">, both in page templates and in rows built later by JS. */
const RUN = /[!-~≥≤]+(?: [!-~≥≤]+)*/g
const RTL_CHAR = /[֐-ࣿיִ-﷿ﹰ-﻿]/
const SKIP = 'bdi, [dir="ltr"], script, style, textarea, input, pre, .kit-mono, svg'

function trimRun(run) {
  let end = run.length
  while (end > 0 && /[.,:;!?]/.test(run[end - 1])) end--
  if (end > 0 && run[end - 1] === ')' && !run.slice(0, end).includes('(')) end--
  let start = 0
  if (run[0] === '(' && !run.slice(0, end).includes(')')) start = 1
  return [start, end]
}

function isolateText(node) {
  const text = node.nodeValue
  if (!RTL_CHAR.test(text)) return
  const parts = []
  let last = 0
  for (const m of text.matchAll(RUN)) {
    const [s, e] = trimRun(m[0])
    const run = m[0].slice(s, e)
    if (!/[A-Za-z/]/.test(run)) continue
    parts.push(text.slice(last, m.index + s), run)
    last = m.index + e
  }
  if (!parts.length) return
  const frag = document.createDocumentFragment()
  for (let i = 0; i < parts.length; i += 2) {
    if (parts[i]) frag.appendChild(document.createTextNode(parts[i]))
    const bdi = document.createElement('bdi')
    bdi.setAttribute('dir', 'ltr')
    bdi.textContent = parts[i + 1]
    // short runs such as "(uid ≥ 10000)" never break across lines
    if (parts[i + 1].length <= 24) bdi.style.whiteSpace = 'nowrap'
    frag.appendChild(bdi)
  }
  if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)))
  node.parentNode.replaceChild(frag, node)
}

export function isolateLtrRuns(root = document.body) {
  if (document.documentElement.dir !== 'rtl' || !root) return
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.parentElement && !n.parentElement.closest(SKIP)) nodes.push(n)
  }
  nodes.forEach(isolateText)
}

let observer = null
export function watchLtrRuns() {
  if (observer) return
  observer = new MutationObserver((records) => {
    if (document.documentElement.dir !== 'rtl') return
    for (const r of records) {
      if (r.type === 'characterData') { if (r.target.parentElement && !r.target.parentElement.closest(SKIP)) isolateText(r.target); continue }
      for (const n of r.addedNodes) {
        if (n.nodeType === 1 && !n.closest(SKIP)) isolateLtrRuns(n)
        else if (n.nodeType === 3 && n.parentElement && !n.parentElement.closest(SKIP)) isolateText(n)
      }
    }
  })
  observer.observe(document.body, { childList: true, subtree: true, characterData: true })
  isolateLtrRuns(document.body)
}
