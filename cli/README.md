# Terminal Invaders

<img width="1145" height="335" alt="image" src="https://github.com/user-attachments/assets/7de87d6e-9392-4d4f-a782-5a1b986b7032" />

## Installation

### Install from package

```bash
npm i terminal-invaders@latest
npx terminal-invaders
```
or

```bash
npm install -g terminal-invaders@latest
```

### Install from source (bash)

```bash
git clone "https://github.com/Dru-429/Terminal-invaders"
cd Terminal-invaders
npm install terminal-kit drawille-canvas figlet
```

## AI agent completion notifications

While you play, a compact green HUD banner can tell you when **Codex CLI** or
**Claude Code** finishes responding. Each notification lasts five seconds;
gameplay and keyboard input continue. Completion means the agent ended a turn,
not that its work succeeded.

On the first interactive launch after installation or upgrade, the game detects
supported agents from local configuration directories or PATH. It asks which
agents to connect and requests confirmation before changing their user settings.
You can skip; the choice is saved separately from your player and scores. With
no detected agents, onboarding silently completes. No agent settings are changed
during npm installation. Setup never installs or starts an agent.

```bash
terminal-invaders setup       # Select agents and confirm local configuration changes
terminal-invaders status      # Inspect detected integrations and configuration paths
terminal-invaders disconnect  # Select integrations and confirm their removal
```

Codex uses its official top-level `notify` command for `agent-turn-complete` JSON.
Claude Code uses a `Stop` command hook, with JSON received on stdin and exec-form
`command`/`args` to avoid shell quoting and Windows npm shim problems. Use current
agent versions; older Claude versions may need upgrading to support exec-form
hooks. Restart agents after setup or disconnect, and review Claude's `/hooks`
menu if it requests approval. Project or managed agent settings can override or
disable user hooks. Stop hooks may also fire before another hook asks Claude to
continue; the banner does not promise that all background work is done.

Setup respects `CODEX_HOME` and `CLAUDE_CONFIG_DIR`, otherwise using
`~/.codex/config.toml` and `~/.claude/settings.json`. Existing settings are retained,
Claude Stop hooks are appended, and conflicting Codex notification commands are
left unchanged with an explanation. Each edited existing configuration gets a
private `.terminal-invaders-*.bak` sibling first. Updates use atomic replacement;
unparseable files and symlinks are left unchanged. Disconnect removes only exact
hooks recorded by this installation, preserving subsequent user edits. Codex
comments are preserved for normal setup/removal; removing a user-reformatted
managed key may reformat TOML comments. Setup failure does not block the game;
run `setup` to retry.

To test without an agent, start the game, then run these in another terminal:

```bash
terminal-invaders notify codex
terminal-invaders notify claude
```

Delivery is entirely local, using `~/.terminal-invaders/events.jsonl`; it needs
no network, backend, daemon, or AI calls. Only event IDs, agent names, fixed
completion messages, and timestamps are saved. Old events are skipped at game
startup. All active game instances receive new events independently, polling
every 250 ms. The file is capped at 1 MiB and resets once all live games have
read it. At capacity, new events are silently dropped while a game has unread
data; unread events are preserved. The display queue holds up to eight waiting
notifications. Very small terminals crop or hide the banner. Private POSIX file
modes apply on macOS/Linux; Windows uses the user's directory ACLs.

Hooks use absolute paths to Node and this installed package, so unrelated working
directories and spaces in paths work. Keep that installation available; after
moving/replacing Node, using a temporary `npx` install, or relocating the package,
run `setup` again. WSL, remote agents, containers, and separate user accounts must
share the same home storage to deliver to the same game. Notifications require
Node.js 18 or later. Automated checks run with `npm test`; build with
`npm run build`, and inspect distribution with `npm pack --dry-run`.

Official contracts: [Codex notifications](https://developers.openai.com/codex/config-advanced/#notifications)
and [Claude Code hooks](https://code.claude.com/docs/en/hooks).

## Controls

| Key | Action |
|---|---|
| Left Arrow | Move ship left |
| Right Arrow | Move ship right |
| Spacebar | Shoot bullet |
| R | Restart game after game over |
| CTRL+C | Quit application |


## Overview

`Terminal Invaders` is a retro-style shooter built 100% for the command line. It uses Braille-character rendering to achieve higher visual fidelity within a text console, delivering smooth pixel-like animation in a terminal window.

Aliens, bullets, and the player ship are drawn on layered drawille canvases and composited together with colorful terminal-kit output. This is a nostalgic Space Invaders clone with modern Node.js tooling for an immediate plug-and-play CLI experience.



## Features

- High-fidelity sprite designs: a custom X-Wing player ship and classic Space Invader monster variants rendered in Braille dots.
- Multi-layered color rendering:
  - Green ship
  - Red aliens
  - Yellow bullets
  using `terminal-kit` for rich terminal colors.
- Smooth 20 FPS gameplay loop with:
  - collision detection
  - bullet life management
  - score tracking
- Responsive controls and strict challenge mode with a 3-bullet active limit for authentic arcade pacing.
- Progressive alien wave system (2x5 start, 3x5, up to 5x5 rows)

## Tech Stack

- Node.js (runtime)
- `drawille-canvas` (Braille-based canvas rendering)
- `terminal-kit` (terminal control, color output, input handling)
- `figlet` (ASCII art Headers and GAME OVER text)


## Technical Highlights

- Layering strategy avoids color bleed by rendering ship, aliens and bullets on separate layers before compositing.
- Custom center alignment logic draws the figlet `GAME OVER` screen with floating overlay text.
- 40ms frame loop supports smooth gameplay and responsive control.

## Contribution Guide

Thank you for considering enhancement of `TERMINAL INVADERS`!

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/your-feature`.
3. Install dependencies and run the game to verify behavior.
4. Make your code changes and keep them focused (gameplay, UI, docs, bug fixes).
5. Add or update tests/docs as needed.
6. Commit with a clear message and push to your fork.
7. Open a pull request with a summary and testing notes.

> We appreciate clean code, minimal side effects, and user-friendly controls.

## Running

```bash
node index.js
```

> Tip: Use `R` to restart and keep chasing higher score multipliers as the alien grid grows.
