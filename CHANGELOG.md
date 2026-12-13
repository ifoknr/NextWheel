# NextWheel changelog

<!-- Each "## vX.Y.Z" section is the release notes and the Telegram post: the Arabic bullets, then a line "**English**" and the same bullets in English. Keep it short (about 760 characters). Commits show IFOKNR only. -->

## v0.0.23
- إصلاح: قراءة التركيبات ما عادت تترك عملية ثانية شغالة أو تعلّق عند الفشل.
- إصلاح: إخفاء الخرائط يتحقق من الذاكرة قبل النسخ، فما يطيح التطبيق لو فشل.
- إصلاح: تحميل الخطوط ما يترك خطأ جافا معلّق.
- ملف الحالة صار يُقرأ بطريقة وحدة في المكتبة والأداة.

**English**
- Fix: reading mountinfo no longer leaves a second process running or hangs on failure.
- Fix: maps hiding checks memory before copying, so a failure no longer crashes the app.
- Fix: font loading no longer leaves a pending Java exception.
- The state file is read the same way by the library and the tool.

## v0.0.22
- شكل جديد (تصميم 8)، نفس الشكل في أدوات NEXT الثلاث: 13 لون هادي بالفاتح والداكن والأسود، خط ثمانية للعربي، قائمة عايمة، وحركة ناعمة. قوستي أبو السيكل في الواجهة.
- الواجهة تفتح أسرع بكثير: كل قراءات الجهاز صارت مع بعض.
- مفاتيح الحمايات صارت «شغّال = محمي»، والإعدادات المحفوظة ما تغيّرت. سجل مباشر داخل الواجهة.
- إصلاحات: سجل الأخطاء في مجلد NextWheel، ومفتاح DenyList ما عاد يقفل نفسه، وصفحة تفشل تعرض «إعادة المحاولة».

**English**
- New look (design 8), the same across all three NEXT tools: 13 calm colours in light, dark and black, the Thmanyah font for Arabic, a floating nav and smooth motion. Bicycle Ghosty on the home screen.
- The WebUI opens much faster: every device read now runs at once.
- Protection switches now read "on = protected"; saved settings are unchanged. Live logs inside the WebUI.
- Fixes: the error log lives in NextWheel's folder, the DenyList switch no longer locks itself, a failed page shows Retry.

## v0.0.21
- تحديثات من Treat Wheel: إصلاح تسرّب ذاكرة في مسارات الأخطاء، وإخفاء أقوى (قراءة maps صارت أخفى، ومعرفة مكان المكتبة بدون قراءة ملفات، وتنظيف بقايا الخصائص).
- إصلاح منطق إخفاء AH وتحسينه.
- RVU يدعم وحدات Morphe مع ReVanced.
- فحص يومي ينبهك لما ينزل تحديث جديد في Treat Wheel.

**English**
- From Treat Wheel: memory leaks fixed on error paths, and stronger hiding (stealthier maps parsing, the library region found without reading files, leftover property bytes cleaned).
- AH hiding logic fixed and improved.
- RVU supports Morphe modules alongside ReVanced.
- A daily check flags new Treat Wheel changes.

## v0.0.20
- شكل جديد (تصميم 5): حالة الأداة بخط كبير ونقطة لون وحدة، خطوط رفيعة بدل الكروت، مفاتيح وأزرار مربّعة، وأرقام بخط mono. داكن وفاتح، ونفس الشكل في أدوات NEXT الثلاث.
- Soft reboot يطلب تأكيد قبل ما يعيد تشغيل Zygote، لأنه يقفل كل التطبيقات.
- كل الأزرار صارت أزرار حقيقية تشتغل بالكيبورد وقارئ الشاشة، مع مؤشر تركيز واضح.

**English**
- New look (design 5): the state in large type with one status dot, hairline rules instead of cards, square switches and buttons, monospace figures. Dark and light, the same across all three NEXT tools.
- Soft reboot asks first before restarting Zygote, since it closes every app.
- Every button is a real button that works with a keyboard and screen readers, with a visible focus ring.

## v0.0.19
- إصلاح: مفاتيح الإعدادات تحفظ حالتها الصح عند التنقّل بين التبويبات — سويتش تطفيه ما عاد يرجع مفعّلاً بعد تغيير الصفحة والرجوع. (من تحديث Treat Wheel الأصلي.)
- أمان: رسائل الأخطاء وتقرير التشخيص تُكتب للملف بدون ما تمر على الـ shell، فما يتنفّذ أي نص داخلها.

**English**
- Fixed: setting switches keep their real state when switching tabs — a switch you turn off no longer comes back on after leaving and returning. (From upstream Treat Wheel.)
- Security: error messages and the diagnostics report are written to file without passing through the shell, so no text inside them can run.

## v0.0.18
- شكل جديد: أيقونة رمادية هادية مثل باقي أدوات IFOKNR، واسم الأداة بخط جديد فوق، وتوقيع IFOKNR في صفحة الحقوق.
- إصلاح: أول فتح للواجهة يبقى على الصفحة، وزر الرجوع ما عاد يطلّعك منها.

**English**
- New look: a calm grey icon like the other IFOKNR tools, the name in new lettering at the top, and IFOKNR's signature in the credits.
- Fixed: the first load of the WebUI stays on the page; Back no longer leaves it.

## v0.0.17
- واجهة رئيسية جديدة بالكامل: لوحة معلومات على طراز NextZygisk — بطاقة رئيسية بحالة الحماية وثلاث إحصائيات، بطاقات حالة، بطاقة الحمايات، معلومات الجهاز، وشبكة أدوات. فاتح/داكن و RTL، وعمودين على التابلت.
- إصلاح: مفاتيح الحماية صارت تطابق الوضع الحقيقي — فشل قراءة الحالة ما عاد يعرضها كلها مفعّلة، وصف «قلب منطق القائمة» الخاص بـ Magisk ينخفي على غير Magisk، والعدّاد يطابق الصفوف الظاهرة. والكلام صار بعرض الصف بدون تظليل.
- شريط التنقل على التابلت أكبر ومتساوي العناصر.

**English**
- Brand-new Home: a NextZygisk-style dashboard — a hero protection-status card with three stats, status cards, a protections card, device info and a tools grid. Light/dark and RTL, two columns on tablets.
- Fixed: protection switches now match the real state — a failed state read no longer shows them all on, the Magisk-only "Denylist logic inversion" row is hidden on non-Magisk roots, and the count matches the visible rows. Row text now fills the width with no shadow behind it.
- Bigger, even tablet navbar.

## v0.0.16
- جديد: وضع نهاري/ليلي للواجهة. مفتاح في الإعدادات (النظام / داكن / فاتح)؛ خيار «النظام» يتبع مظهر جهازك ويتغيّر فورًا، والاختيار محفوظ. الوضع الداكن يبقى الافتراضي، وكل الصفحات صارت واضحة في الوضع الفاتح. متوفّر بكل اللغات.

**English**
- New: a day/night theme for the WebUI. A switch in Settings (System / Dark / Light); "System" follows your device's appearance and updates live, and your choice is saved. Dark stays the default, and every page now reads cleanly in light mode. Available in every bundled language.

## v0.0.15
- The root manager's module list shows NextWheel's status and its protections: whether
  it is working (or why not: crashed, Zygisk stopped, NextZygisk not found, paused,
  disabled), and how many protections are active and inactive, for example
  "✅ Working | 🛡️ 9 active, 0 inactive (9/9)". It refreshes every 30 seconds and right
  after a change in the WebUI.

## v0.0.14
- Updates from the root manager: module.prop has an updateJson link to this repository,
  and each release updates update.json, so the next versions show up as updates
  automatically.

## v0.0.13
- Fixed: the module banner did not show in the root manager. The installer now extracts
  banner.png, and module.prop points to it relative to the module folder (banner=banner.png).

## v0.0.12
First NextWheel release, based on Treat Wheel 0.0.11 by ThePedroo.

**NextZygisk support**
- The installer accepts NextZygisk as the Zygisk provider (it was rejected by the ReZygisk
  version check). ReZygisk 508 or higher still works.
- The dashboard shows when Zygisk stops or NextZygisk skips the root unmount, instead of
  showing "Working" from an old status file.
- Shows NextSUSFS when it is installed.

**Fixes**
- No more false "Crashed while hiding": the crash check now tells a slow process from one
  that died, and a data race in the companion is fixed.
- The companion always answers when a mount line can't be read.
- Turning a protection off no longer turns the status yellow; only real problems do.

**WebUI**
- Redesigned live dashboard and actions page, refreshed every few seconds.
- All nine protections on by default.
- Arabic translation with right-to-left layout; 11 languages in total.
- Sora and Noto Kufi Arabic fonts, bundled so the WebUI works offline.
- Fits phones and tablets, with a compact floating navbar.
- Module banner in the root manager.

**Performance**
- Optimized release builds, cached state and font scans in the companion, mmapped ELF
  images and faster string helpers.

**Rebrand**
- Shown as NextWheel everywhere, with ifoknr credited next to the Treat Wheel developers.
  The module id stays `treat_wheel`, so it installs over Treat Wheel and keeps its settings.
