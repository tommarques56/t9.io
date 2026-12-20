# Install T9.io

T9.io runs coding agents on your computer (or server) and lets you control them from the desktop app, web app, or mobile app. Install T9.io on the machine where your agents will run first.

## Requirements

You need at least one installed, authenticated coding agent (provider) before starting a thread. You can launch T9.io first and set up providers from the [Welcome page](./welcome-page.md) or **Settings → Providers**.

## Command line

Install the `t9` command to `~/.local/bin`:

```bash
# macOS / Linux
curl -fsSL https://t9.io/install.sh | sh
```

```powershell
# Windows (PowerShell)
irm https://t9.io/install.ps1 | iex
```

Set `T9IO_CHANNEL=nightly` for nightly builds or `T9IO_VERSION=<ver>` to pin a version. To try once without installing, run `npx t9@latest` (requires Node.js; always runs the latest stable release).

| Task                          | Command                                                                 |
| ----------------------------- | ----------------------------------------------------------------------- |
| Start server and open web app | `t9` (or `t9 ./my-project`)                                             |
| Start server without browser  | `t9 serve`                                                              |
| Set up remote access          | `t9 up` ([Remote access](./remote-access.md))                           |
| Run in the background         | `t9 service install` ([Background service](./background-service.md))    |
| Update                        | `t9 update`                                                             |
| Reclaim database space        | `t9 doctor` ([Details](./background-service.md#reclaim-database-space)) |
| Uninstall                     | `t9 uninstall`                                                          |

If `t9` reports a server is already running, connect with `t9 pair` or pass a separate `--base-dir`. Run `t9 --help` for all commands.

### Intel Macs

There is no standalone `t9` binary for Intel Macs—use the desktop app, or build a server from source with `vp` ([development runbook](https://github.com/pingdotgg/t9io/blob/main/docs/operations/00_development.md#first-checkout)):

```bash
git clone https://github.com/pingdotgg/t9io
cd t9io && vp i && vp run build:desktop
node apps/server/dist/bin.mjs
```

## Desktop app

Choose your installer on the [download page](https://t9.io/download) or install via a package manager:

| Platform                | Command                                                        |
| ----------------------- | -------------------------------------------------------------- |
| macOS                   | `brew install --cask t9io`                                     |
| Windows                 | `winget install T9Tools.T9Code` or `scoop install extras/t9io` |
| Debian / Ubuntu         | `sudo apt install ./T9-Code-*.deb`                             |
| Arch Linux              | `yay -S t9io-bin` (or `yay -S t9io-nightly-bin`)               |
| Nix (flakes, Nix 2.30+) | `nix profile add github:NixOS/nixpkgs/nixos-unstable#t9io`     |

If you haven't added the Extras bucket, run `scoop bucket add extras` before installing with Scoop.

- **Ubuntu and Debian**: Install the `.deb` package. T9.io asks for your password when it installs an update.
- **Linux AppImage**: Make the file executable and run it directly (`chmod +x ./T9-Code-*.AppImage && ./T9-Code-*.AppImage`). Extracted copies cannot update themselves. If you already extracted the app, point your shortcut to the original AppImage. On Ubuntu or Debian, you can also install the `.deb` and use its launcher.
- **Arch Linux**: Update AUR packages with your AUR helper (`yay -Syu`).
- **NixOS / Home Manager**: Add `pkgs.t9io` to `environment.systemPackages` or `home.packages` (`t9io-desktop` launches the app; `t9` is included). Update via Nix rather than the in-app updater.

### The `t9` command

The desktop app bundles `t9` and sets it up on first launch (manage anytime under **Settings → About → t9 command**). Use **Add to PATH** if needed, then open a new terminal.

- **Open a folder in the running desktop app**: Run `t9 app` (or `t9 app ../my-project`) from a terminal, or drag folders from your file manager onto the desktop sidebar.

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Sharing & access** to run agents and projects inside WSL (install provider CLIs inside that distro). T9.io manages its own server runtime inside WSL automatically. With **WSL only** on, the `t9` command installs inside that distro, where it uses the same server and data as the app.

## Mobile app

Install from the [App Store](https://apps.apple.com/us/app/t9io-remote-claude-more/id6787819824) or [Google Play](https://play.google.com/store/apps/details?id=com.t9io.t9io) (QR codes are also in **Settings → About → Mobile app**). The mobile app connects to a server on another machine via [remote access](./remote-access.md).

- Store builds work with both Stable and Nightly servers. Optional Android beta APKs are under [Android beta releases](https://github.com/pingdotgg/t9io/releases?q=android-beta-).
- If the mobile app crashes on launch, open **Settings → Diagnostics** on the next launch to copy recent startup crash reports.

## Providers

Open **Settings → Providers** (web or desktop), select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**.

| Provider         | Install and authenticate                                                                                                                | Guide                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**        | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**       | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**   | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**  | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**     | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**         | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**           | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**    | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**           | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **ACP Registry** | Add GitHub Copilot and other agents in **Settings → Providers → Add provider → Show more**.                                             | [ACP](./providers-acp.md)                 |

- **Binary path**: If a CLI isn't on the server's `PATH` (common with version managers), set **Binary path** in the provider's settings.
- **Updates**: Click **Update now** on outdated provider cards (supports Homebrew, mise `latest`, npm/pnpm/Yarn/Bun/Volta/Vite+, or the CLI's own updater; update Nix, Chocolatey, or pinned mise installs manually).
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a working CLI times out during T9.io's readiness check, increase its probe deadline (in milliseconds) in the server's environment (or systemd override / `service.env`) and restart:

```bash
T9IO_CODEX_PROBE_TIMEOUT_MS=60000 T9IO_CLAUDE_PROBE_TIMEOUT_MS=60000 t9 serve
```

| Provider     | Environment variable                 |
| ------------ | ------------------------------------ |
| Codex        | `T9IO_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `T9IO_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `T9IO_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `T9IO_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `T9IO_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `T9IO_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `T9IO_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `T9IO_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `T9IO_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `T9IO_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Next steps

- [User guide index](./README.md): overview of how T9.io works.
- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): control when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Updating T9.io](./updating.md): keep apps, servers, and providers up to date.
