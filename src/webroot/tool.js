/* INFO: Everything NextWheel specific the shared design kit (kit/) needs. The kit files
           themselves are identical in NextZygisk, NextWheel and NextSUSFS. */
export default {
  id: 'nextwheel',
  name: 'NextWheel',
  /* INFO: Hero and brand sticker, a file in kit/stickers/ (Ghosty on a bicycle). */
  sticker: 's1-10',
  stickerAlt: { ar: 'غوستي، شبح NextWheel', en: 'Ghosty, mascot of NextWheel' },
  /* INFO: The mode key is the one the old theme selector used (system, dark, light), so a
             saved choice survives the update. */
  storage: { mode: '/TreatWheel/theme', theme: '/TreatWheel/palette' },
  defaultTheme: 'forest',
  defaultMode: 'system'
}
