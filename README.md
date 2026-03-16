# The Forge

A macOS desktop app for managing Claude Code agents in a pixel art office environment. Each AI agent becomes an animated character that walks around, sits at desks, and visually reflects what they're doing — typing when writing code, reading when searching files, relaxing on the couch when idle.

![The Forge](themes/office/theme-preview.png)

## Features

- **Pixel Art Office** — Top-down office environment with furniture, walls, floors, and characters
- **Agent Management** — Spawn multiple Claude Code agents, each with their own terminal and character
- **Live Activity Tracking** — Characters walk to their desk when working and return to the lounge when idle
- **Layout Editor** — Build your own office with the built-in editor (press E). Place desks, chairs, sofas, plants, and more
- **Theme System** — Swappable theme packs with different environments (Modern Office, Medieval Castle)
- **Dynamic Seating** — Desk seats are permanently assigned per agent. Lounge seats are shared. The system auto-detects workstations and lounge areas from your layout
- **Sub-Agent Visualization** — When Claude spawns sub-agents, new characters appear and disappear with matrix effects
- **Sound & Notifications** — Audio chimes when agents need attention
- **Skip Permissions Mode** — Toggle `--dangerously-skip-permissions` for autonomous agent operation

## Getting Started

### Prerequisites

- **Node.js** 18+
- **Claude Code** CLI installed (`npm install -g @anthropic-ai/claude-code`)
- **macOS** (Electron app with macOS-specific title bar)

### Install & Run

```bash
git clone https://github.com/Jared-Waldroff/The-Forge.git
cd The-Forge
npm install
npm run dev
# In another terminal:
npm run start
```

For development (with hot reload):

```bash
npm run dev          # Starts Vite dev server + esbuild watcher
npx electron dist/main/index.js   # Launch Electron
```

### Build for Distribution

```bash
npm run package      # Creates macOS .app bundle
```

## Layout Editor

Press **E** or click the **Edit** button in the title bar to enter the editor.

- **Select** — Click furniture to select, drag to move, Del to remove, R to rotate, T to toggle state
- **Floor** — Paint floor tiles with color swatches and brightness control
- **Wall** — Toggle tiles between wall and floor
- **Furniture** — Browse categories and place items
- **Pick** — Eyedropper to copy colors from any tile or furniture
- **Erase** — Remove tiles to void
- **Undo/Redo** — Cmd+Z / Cmd+Shift+Z

Adding more desks/chairs automatically creates more workstations. Adding sofas/benches creates more lounge seats. The system is fully dynamic.

## How It Works

1. Click **+** to spawn a new agent (select a project folder)
2. The character walks in from the door and sits on the couch
3. Type a prompt — the character walks to their assigned desk and starts typing
4. When Claude finishes — the character gets up and returns to the lounge
5. Multiple agents share the office, each with their own desk

### Architecture

- **Electron** main process — PTY management, theme loading, JSONL file watching
- **React** renderer — Canvas-based pixel art engine with 60fps game loop
- **Transcript Parser** — Watches Claude Code's JSONL session files for tool usage and turn completion events
- **Theme System** — PNG sprites parsed to hex color arrays, with HSL colorization and auto-tiling walls

## Project Structure

```
src/
  main/           # Electron main process
    agentManager   # PTY spawn/kill for Claude Code
    themeManager   # Theme discovery and asset loading
    transcriptParser # JSONL parsing for agent status
    fileWatcher    # File watching with triple-redundant watchers
  renderer/        # React UI
    engine/        # Game loop, character AI, office state
    layout/        # Tile maps, furniture catalog, seat detection
    sprites/       # Sprite caching, colorization, hue shifting
    editor/        # Layout editor tools and toolbar
    components/    # OfficeCanvas, TitleBar, Settings, Zoom
    terminal/      # xterm.js terminal panel
themes/
  office/          # Modern tech office theme
  medieval/        # Medieval castle theme (WIP)
```

## Credits

- **Pixel Agents** — The original VS Code extension this project was forked from. The Forge adapts the pixel art engine and office simulation from Pixel Agents into a standalone Electron app with enhanced agent management.
- **JIK-A-4** — Character sprites based on the [Metro City free topdown character pack](https://jik-a-4.itch.io/metrocity-free-topdown-character-pack) by JIK-A-4.

## License

MIT
