# <img src="docs/images/app-icon.png" width="64" align="absmiddle" alt=""> Codex Slider

[![CI](https://github.com/jiediking/codex-slider/actions/workflows/ci.yml/badge.svg)](https://github.com/jiediking/codex-slider/actions/workflows/ci.yml)

Customize Codex’s **Default** slider on macOS. Set a model and reasoning level for each of 3–7 stops. Drag once to switch both.

[Install or update](#install-or-update) · [15s demo (MP4)](docs/media/demo.mp4)

![The five stops in order are GPT-6.2 Sol at High and Max, then GPT-6.3 Astra at Medium, High and Ultra.](docs/images/demo.gif)

## Install or update

**Requires** Apple silicon, macOS 15+, Codex desktop with ChatGPT sign-in, and [arm64 Node.js](https://nodejs.org/en/download) 22.x (22.22.3 or later), 24.x, or 26.x.

Quit **Codex Slider** if it’s open. Run this in Terminal.

```sh
/bin/bash -o pipefail -c '/usr/bin/curl -fsSL https://raw.githubusercontent.com/jiediking/codex-slider/main/install.sh | /bin/bash'
```

Codex can stay open during installation. Updates keep your presets.

[Download 0.6.10](https://github.com/jiediking/codex-slider/releases/tag/v0.6.10) · [DMG](https://github.com/jiediking/codex-slider/releases/download/v0.6.10/Codex-Slider-0.6.10-macOS-arm64.dmg) · [Checksums](https://github.com/jiediking/codex-slider/releases/download/v0.6.10/SHA256SUMS.txt)

The app is locally signed and unnotarized. If macOS blocks a download you trust, see [Apple’s Open Anyway instructions](https://support.apple.com/en-us/102445).

## How to use

1. **Set your stops.** Open **Codex Slider** from Applications. Choose distinct presets and drag to reorder them. You can use the same model at different reasoning levels.
2. **Launch from Slider.** Click **Save & launch Codex** or **Launch Codex**. If Codex is open, use the reopen button. When prompted, save your work, quit Codex with ⌘Q, then continue in Slider.
3. **Drag to switch.** In Codex, switch to **Default** if needed. Open **Default model** in the message box and drag the slider.

**Slider quits automatically once it verifies your presets in Codex. Codex stays open.**

### Profiles

Slider opens with your last selection. A fresh install starts with one **Default** profile. When upgrading, your existing stops become **Default** in their original order.

- **New** starts with three available presets. Each profile holds 3–7 stops.
- **Save** updates only the selected profile. Launch or reopen Codex through Slider to apply it.
- Choose another **Profile** to switch. If you have edits, you can save them, discard them or cancel the switch.
- Use **•••** to rename or delete the selected profile. Deleting returns you to the most recently used remaining profile. You can keep 1–6 profiles, including **Default**. At six, delete one to make room.

The first write upgrades `~/Library/Application Support/Codex Slider/settings.json` to the multi-profile format. Back up this file before upgrading if you plan to return to an older version.

<details>
<summary>See how the five demo presets are configured</summary>

<img src="docs/images/preset-editor.png" width="460" alt="Five saved presets in Codex Slider. The fourth stop selects GPT-6.3 Astra at High reasoning.">

</details>

## FAQ

**Still waiting for verification?** Leave Slider open. In Codex, choose **Default** and open **Default model** so Slider can check the visible stops.

**Codex updated?** Launch it through Slider again. If verification passes, you can keep using this version of Slider.

**Missing a new model?** Reopen Slider to refresh your account’s model list, then edit a preset.

**Want the original slider back?** Quit Codex and reopen it from its own icon.

## Local debugging

On first use, choose **Enable & launch** only on a trusted Mac. Slider uses a local debugging connection that lets other apps inspect or change Codex. **The connection stays open until you quit Codex**, even after Slider exits.

<details>
<summary>Development and releases</summary>

Checks require Node.js, Python 3 and Bash. Building the app also requires Xcode Command Line Tools.

```sh
npm run check
npm test
python3 scripts/build_macos.py --arch arm64
```

Build output goes to `dist-app/`.

Use the [manual release workflow](https://github.com/jiediking/codex-slider/actions/workflows/release.yml) to **prepare** a candidate from a successful `main` build. Follow `TESTING.md` on a Mac. After approval, **publish** with the candidate run ID and tested DMG SHA256. The workflow verifies downloads and updates the installer and README.

</details>

An unofficial companion for Codex. [MIT License](LICENSE).
