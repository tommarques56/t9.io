# CLI reference (`t9`)

The `t9` command runs and manages T9.io servers, background services, remote access, threads, workflows, and diagnostics. Run `t9 --help` or `t9 <command> --help` for full flags.

See [Install T9.io](./install.md#command-line) for installation (`curl -fsSL https://t9.io/install.sh | sh`, `irm https://t9.io/install.ps1 | iex`, or `npx t9@latest`).

## Running and connecting

| Command                  | Description                                                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `t9 [path]` / `t9 start` | Start a foreground server and open the web app (optionally in a project directory).                                              |
| `t9 serve`               | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                     |
| `t9 app [path]`          | Open a directory as a project/thread in the running desktop app.                                                                 |
| `t9 up`                  | Interactive setup for remote access (T9 Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `t9 connect`             | Manage T9 Connect (`t9 connect`, `--for <email>`, `request`, `status`, `login`, `logout`, `link`, `unlink`).                     |
| `t9 status`              | Show how other devices can reach this host (`--json`).                                                                           |
| `t9 pair`                | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                    |

## Background service and updates

| Command               | Description                                                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `t9 service`          | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `t9 update [version]` | Update `t9` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                                    |
| `t9 install`          | Install this version as the `t9` command. To install the background service, run `t9 service install`.                                              |
| `t9 uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.t9/userdata` and `service.env`).                                        |

## Threads, projects, and workflows

| Command       | Description                                                                                                                                                                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `t9 thread`   | Script threads on the host (`start`, `send`, `show`, `configure`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-t9-thread). |
| `t9 project`  | Manage projects on the host (e.g. `t9 project add <path> --track <folder>`).                                                                                                                                               |
| `t9 workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                                     |

## Environments, auth, themes, and policy

| Command          | Description                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `t9 environment` | Name this environment on every device (`t9 environment name "Big Box"`, `--reset`), or link peer environments (`link <addr> --pairing-code <code> --access <mode>`, `--from <file>`). |
| `t9 auth`        | Manage pairing codes, sessions, and T9 Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`).                                |
| `t9 theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                   |
| `t9 policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                                             |

## Diagnostics and maintenance

| Command            | Description                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `t9 doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `t9 browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `t9 browser open`  | Open a URL in the thread's built-in browser or the default browser; Linux terminals use it as `BROWSER`.   |
| `t9 trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `t9 triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the T9 triage playbook.                    |
| `t9 feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
