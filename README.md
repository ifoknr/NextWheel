<div align="center">

<img src="docs/banner.png" alt="NextWheel" width="100%">

[![Release](https://img.shields.io/github/v/release/ifoknr/NextWheel?color=34d399&label=release)](https://github.com/ifoknr/NextWheel/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/ifoknr/NextWheel/total?color=34d399)](https://github.com/ifoknr/NextWheel/releases)
[![License](https://img.shields.io/badge/license-AGPLv3-5b8cff)](LICENSE)

</div>

# NextWheel

A fork of Treat Wheel by [ThePedroo](https://github.com/ThePedroo), the general purpose root hiding module, made to work with [NextZygisk](https://github.com/ifoknr/NexTZygisk). NextWheel is the app layer of the NEXT stack.

> [!WARNING]
> **Personal project, use at your own risk.** Keep a way to boot without modules (safe mode) before you install it.

## The NEXT stack

| Layer | Module | Role |
| --- | --- | --- |
| Apps | **NextWheel** | Hides the Zygisk and root environment inside apps |
| Zygote | [NextZygisk](https://github.com/ifoknr/NexTZygisk) | Standalone Zygisk that loads NextWheel |
| Kernel | [NextSUSFS](https://github.com/ifoknr/NextSUSFS) | Hides traces at the kernel level with SuSFS |

## Features

- C99
- Traceless
- Low complexity
- Works with NextZygisk as well as ReZygisk
- Shows NextSUSFS when it is installed

### Dashboard

- **Home**: whether hiding is working, when it crashed, and when Zygisk stopped, with every protection at a glance and your device details.
- **Actions**: one switch per protection (on means protected), ignore mode, an in-app live log viewer, diagnostics export, the denylist and soft reboot.
- **Settings**: mode (Light, Dark, Black or System), 13 colour themes and 11 languages, including Arabic, for phones and tablets.

### One look across the NEXT tools

NextWheel, [NextZygisk](https://github.com/ifoknr/NexTZygisk) and [NextSUSFS](https://github.com/ifoknr/NextSUSFS) share the same design:

- **13 calm colour themes**: eight taken from photo palettes and five soft ones, each in light, dark and black.
- **Thmanyah Sans** for Arabic and **Inter** for Latin, bundled offline.
- **A floating bottom bar** on phones and a compact side rail on tablets, with smooth, quiet motion (simple fades if you reduce motion).
- **Ghosty on a bicycle** on the home screen, over a faint sticker pattern and a light paper grain.
- **Opens fast**: every device read runs at the same time.
- **Arabic done right**: paths, versions and names keep their order inside Arabic text.

<p align="center"><img src="docs/screenshots.png" alt="NextWheel WebUI" width="100%"></p>

## Requirements

- Magisk Official, KernelSU Official (or API compliant), or APatch
- NextZygisk, or ReZygisk 508 or higher
- Android 7.1 or higher

## Install

1. Download `NextWheel.zip` from [Releases](https://github.com/ifoknr/NextWheel/releases/latest).
2. Install it from your root manager → Modules → Install from storage.
3. Reboot, then open the module's WebUI.

## Support

Questions and bugs about NextWheel go to [this repository's issues](https://github.com/ifoknr/NextWheel/issues). Please don't report NextWheel problems to the Treat Wheel developers.

> [!WARNING]
> Absolutely NO support will be given if requirements are NOT met.

## Usage

The only feature that requires setup is RVU (ReVanced Umount). Despite the name, it also supports Morphe.

ReVanced/Morphe modules MUST include a `tw_config` file in their module folder with the following content:

```properties
module_type=revanced
allow_umount=true
```

For Morphe modules, use `module_type=morphe` instead. The value must be exactly `revanced` or `morphe` (lowercase, nothing else on the line, Unix line endings).

Which will allow NextWheel to enumerate the amount of ReVanced/Morphe modules -- hence amount of mounts it should find -- and umount them. This is the same file Treat Wheel reads, so modules that already support Treat Wheel work unchanged.

> [!NOTE]
> NextWheel keeps Treat Wheel's module ID (`treat_wheel`) and data folder (`/data/adb/treat_wheel`), so it installs over an existing Treat Wheel and keeps its settings. Only one of the two can be installed at a time.

## Developers

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/ifoknr"><img src="https://github.com/ifoknr.png?size=120" width="96" alt="IFOKNR"><br><b>ifoknr</b></a><br>
      NextWheel
    </td>
    <td align="center">
      <a href="https://github.com/ThePedroo"><img src="https://github.com/ThePedroo.png?size=120" width="96" alt="ThePedroo"><br><b>ThePedroo</b></a><br>
      Treat Wheel
    </td>
    <td align="center">
      <a href="https://github.com/RainyXeon"><img src="https://github.com/RainyXeon.png?size=120" width="96" alt="RainyXeon"><br><b>RainyXeon</b></a><br>
      Treat Wheel and WebUI
    </td>
  </tr>
</table>

NextWheel is built on the work of the Treat Wheel developers and [The PerformanC Organization](https://github.com/PerformanC).

- **Design**: [Thmanyah Sans](https://thmanyah.com) (Arabic), [Inter](https://rsms.me/inter/) (Latin, SIL OFL), [Keyline](https://github.com/ifoknr/library-UI) icons (MIT), and the Ghosty stickers by IFOKNR.

## License

NextWheel, like Treat Wheel, is licensed under [AGPLv3 License](LICENSE). You can read more about it on [Open Source Initiative](https://opensource.org/licenses/AGPL-3.0).
