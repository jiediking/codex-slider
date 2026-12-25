# <img src="docs/images/app-icon.png" width="64" align="absmiddle" alt=""> Codex Slider

[![CI](https://github.com/jiediking/codex-slider/actions/workflows/ci.yml/badge.svg)](https://github.com/jiediking/codex-slider/actions/workflows/ci.yml)

Switch the model and reasoning level together by dragging Codex’s **Default** slider on macOS. Save up to **6 profiles**, each with **3–7 stops**. Codex Slider opens with the profile you used last.

[Install or update](#install-or-update) · [Manage profiles](#profiles) · [Watch the 23-second demo (MP4)](docs/media/demo.mp4)

[![Create a three-stop Quick tasks profile, add a fourth stop, save, then switch back to Default and use its five stops in Codex.](docs/images/demo.gif)](docs/media/demo.mp4)

The demo uses example profiles and a screenshot of Codex. Available models and reasoning levels depend on your account.

## Install or update

**Requires** Apple silicon, macOS 15+, Codex desktop with ChatGPT sign-in, and [arm64 Node.js](https://nodejs.org/en/download) 22.x (22.22.3 or later), 24.x, or 26.x.

**Upgrading from 0.6.x?** Your existing stops keep their order in a profile called **Default**. If you might downgrade, back up `~/Library/Application Support/Codex Slider/settings.json` first. Older versions can’t read the new format once Slider writes it.

Quit **Codex Slider** if it’s open. Codex can stay open during installation. Run this in Terminal.

```sh
/bin/bash -o pipefail -c '/usr/bin/curl -fsSL https://raw.githubusercontent.com/jiediking/codex-slider/main/install.sh | /bin/bash'
```

[Download 0.7.0](https://github.com/jiediking/codex-slider/releases/tag/v0.7.0) · [DMG](https://github.com/jiediking/codex-slider/releases/download/v0.7.0/Codex-Slider-0.7.0-macOS-arm64.dmg) · [Checksums](https://github.com/jiediking/codex-slider/releases/download/v0.7.0/SHA256SUMS.txt)

The app is locally signed and unnotarized. If macOS blocks a download you trust, see [Apple’s Open Anyway instructions](https://support.apple.com/en-us/102445).

## How to use

1. **Set your stops.** Open **Codex Slider** from Applications. Choose a profile, then pick a model and reasoning level for each stop. Each pair must be unique. Drag the rows to reorder them.
2. **Apply the profile.** Click **Launch Codex** or **Save & launch Codex**. If Codex is already open, choose **Reopen to apply** or **Save & reopen Codex**. When prompted, save your work, quit Codex with ⌘Q, then continue in Slider. On first use, review [local debugging](#local-debugging) before enabling it.
3. **Drag to switch.** In Codex, switch to **Default** if needed. Open **Default model** in the message box and drag the slider.

**Slider quits automatically once it verifies your presets in Codex. Codex stays open.**

### Profiles

A fresh install starts with one **Default** profile. You can keep a short slider for quick tasks and a longer one for code reviews. **Save** keeps your edits in Slider. To change the slider in Codex, launch or reopen Codex through Slider.

| Task | In Codex Slider |
| --- | --- |
| Create | Click **New**, name the profile and choose **Create profile**. Each new profile starts with three default stops from your available models. |
| Edit | Change the selected profile’s stops, then click **Save**. Other profiles stay unchanged. |
| Switch | Choose a name under **Profile**. If you have unsaved edits, save them, discard them or cancel the switch. |
| Rename or delete | Open **•••**. Deleting a profile selects the most recently used remaining one. You must keep at least one profile. |
| Make room | At six profiles, **New** is disabled. Delete a profile you no longer need to create another. |

<details>
<summary>See how the five demo presets are configured</summary>

<img src="docs/images/preset-editor.png" width="520" alt="The Default profile in Codex Slider 0.7.0. The five stops are GPT-6.2 Sol at High and Max, then GPT-6.3 Astra at Medium, High and Ultra.">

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
