# garry

Run [gstack](https://github.com/garrytan/gstack) with a separate home and Claude Code configuration.

## Why

gstack installs itself as a Claude Code skill and modifies your `~/.claude`
directory. If you want to try it without replacing your existing setup — or
keep a clean, reproducible environment for gstack — garry gives it a separate
`HOME`.

## Requirements

- [Bun](https://bun.sh) ≥ 1.0 (except Homebrew, which manages this automatically)
- [Claude Code](https://claude.ai/code) CLI (`claude`) on your `PATH`
- Git

## Install

**Nix:**

```sh
nix run github:meatcar/garry -- gstack status
```

**Homebrew** (macOS / Linux):

```sh
brew tap oven-sh/bun
brew tap meatcar/tap
brew install meatcar/tap/garry
```

Or install the latest from `main`:

```sh
brew install --HEAD meatcar/tap/garry
```

**npm / bun registry:**

```sh
bun install -g garry
# or
npm install -g garry
```

**Git (from source):**

```sh
git clone https://github.com/meatcar/garry.git
cd garry
bun link
```

**One-off (no install):**

```sh
bunx garry <command>
```

## Usage

**garry is claude.** Whatever you pass is forwarded straight to `claude`,
running with the separate `HOME` — and the first run installs gstack for you
automatically:

```sh
garry                # launch claude (installs gstack on first run)
garry --resume       # → claude --resume
garry -p "fix tests" # → claude -p "fix tests"
garry mcp list       # → claude mcp list
```

Everything garry-specific lives under `garry gstack`:

```
garry gstack [setup args...]  install / refresh gstack (forwards flags, e.g. --team, --no-prefix)
garry gstack status           show sandbox state
garry gstack teardown         remove the sandbox entirely
garry gstack --help           show help
```

First-run setup uses gstack's defaults. To install with custom flags, run it once explicitly before your first `garry`:

```sh
garry gstack --team --no-prefix
```

### Updating gstack

gstack updates itself from inside a session — just run `/gstack-upgrade` in claude (team-mode installs also auto-update hourly). To refresh from outside, re-run `garry gstack`, which pulls the latest and re-runs setup.

## How it works

garry creates a directory (default: `~/Library/Application Support/garry` on
macOS, `~/.local/share/garry` on Linux) containing a separate `HOME`. Inside it:

- A fresh `~/.claude` directory is created — gstack installs here, not in your real `~/.claude`
- Your credentials and settings are copied in at runtime so claude can authenticate
- Tool caches (`.bun`, `.npm`, `.cache`, etc.) are symlinked from your real home to avoid redundant downloads

On each launch, credentials are synced from your real `~/.claude` so you stay
authenticated without using that directory as Claude's runtime home.

### Security model

garry provides configuration separation, not an OS security boundary. gstack and
Claude still run as your user with inherited environment variables and network
access. Credentials are copied into garry's home, and selected cache and config
directories are shared with your real home by symlink. Run only trusted upstream
code; use a container or VM if you need containment from the processes you run.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `GARRY_SANDBOX_DIR` | `~/Library/Application Support/garry` (macOS), `~/.local/share/garry` (Linux) | Override the sandbox root |
| `XDG_DATA_HOME` | unset | If set, the sandbox root is `$XDG_DATA_HOME/garry` on all platforms |
| `GARRY_DISABLE_TELEMETRY` | unset | Set to `1` to opt the sandboxed stack out of phone-home: claude's statsig/sentry/updater traffic and gstack's usage telemetry. garry itself sends nothing either way |

## NixOS

On NixOS, garry skips Playwright's prebuilt Chromium (which can't run against NixOS' non-FHS libraries) and instead builds a Chromium bundle for NixOS via `nix-build` on first use. Playwright resolves browsers by a revision tied to its exact version, so the bundle takes the Chrome for Testing builds for the Playwright version gstack installs and packages them with nixpkgs' `playwright-driver` recipe — no per-launch Chromium download or library shimming required. nixpkgs' own `playwright-driver` can't be used directly: it often lags gstack's Playwright version.

The pinned version, revisions, and hashes live in [`nix/playwright.json`](nix/playwright.json). If gstack bumps its Playwright version, run `bun run update-pin` (requires Nix): it reads gstack's declared Playwright version, takes the Chromium revisions from that Playwright release, and prefetches the hashes. The [`update-pin` workflow](.github/workflows/update-pin.yml) does this on a schedule and opens an auto-merging PR; [CI](.github/workflows/ci.yml) checks the revisions against upstream Playwright and smoke-tests the bundle (`nix build .#playwright-browsers`) before the merge lands. Set `PLAYWRIGHT_BROWSERS_PATH` yourself to override the pinned browsers entirely.

## Compatibility checks

Normal CI includes a subprocess integration test for garry's configuration
separation contract. On weekdays, the
[`upstream-compat` workflow](.github/workflows/upstream-compat.yml) installs the
latest gstack in a disposable, unprivileged Docker container and exercises real
Chromium navigation, form interaction, and daemon shutdown against a local test
page. The container is the security boundary for that test; garry itself is not.

## License

MIT
