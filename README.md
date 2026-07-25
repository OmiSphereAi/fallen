# Fallen Realms

**2D top-down pixel strategy** — rebuild civilization from a lone survivor through logistics, people, institutions, and time.

> No magic. All power derives from people, knowledge, logistics, institutions, culture, and time.

Pure **browser** game (TypeScript · Vite · PixiJS). Open a URL and play — no install, no backend.

## Status

| Phase | Focus | Status |
|-------|--------|--------|
| **1** | Vertical slice: survivor, signals, recruits, production, save/load | **Playable** |
| 2 | Characters, logistics, seasons, military, territory | Planned |
| 3 | AI kingdoms, diplomacy, ruins, events | Planned |
| 4 | Empire longevity, culture, tech eras, succession | Planned |

## Play (local)

```bash
npm install
npm run dev
```

Open the URL Vite prints (default `http://localhost:5173`).

```bash
npm run build    # static site → dist/
npm run preview  # serve dist/ locally
```

## Controls

| Input | Action |
|-------|--------|
| **WASD** / arrows | Move player |
| **Click** | Select person/building · place build · loot ruin |
| **G** | Scavenge current tile |
| **MMB / RMB** drag | Pan camera |
| **Wheel** | Zoom |
| **Space** | Pause / resume |
| **1 / 2 / 3** | Speed 1× / 2× / 4× |
| UI | Build, Signals, Welcome recruits, Assign workers, Save/Load |

## Phase 1 loop

1. You start alone at dusk in a **ruined outpost**.
2. **Scavenge** (G) and **loot ruins** for food, wood, stone, tools.
3. Build a **Forage Camp** and assign yourself (or later recruits).
4. Raise a **Smoke Column** (or other signal) to attract named specialists.
5. Build a **Lean-to** for housing, then **Welcome** arrivals.
6. Light a **Hearth**, expand production (wood camp, quarry, workshop).
7. Survive the night — food matters more in the dark without a hearth.
8. **Save** to IndexedDB or **Export JSON**; load anytime.

## Architecture

```
src/
  core/       types, seeded RNG, event bus
  data/       buildings, recruits, signals (data-driven)
  sim/        World simulation (independent of rendering)
  render/     PixiJS + camera
  ui/         DOM HUD overlay
  save/       IndexedDB + JSON download/upload
  game/       orchestrator + loop
```

- **Simulation** can tick without the renderer (deterministic-friendly seeded RNG).
- **Rendering** is a pure view over `World.state`.
- **Persistence** is fully client-side.

## Deploy: static site

Build output is `dist/` (relative asset paths via `base: './'`).

### GitHub Pages

1. **Settings → Pages → Source**: GitHub Actions (recommended), or deploy `dist/` from `main` / `gh-pages`.
2. Workflow included: `.github/workflows/deploy-pages.yml`
3. After push to `main`, the site publishes automatically.
4. Or manual: `npm run build` and upload `dist/` as Pages artifact / `gh-pages` branch.

For project pages (`https://user.github.io/fallen/`), `base: './'` already works.

### Render (Static Site)

1. New → **Static Site**
2. Connect this repo
3. **Build command:** `npm install && npm run build`
4. **Publish directory:** `dist`
5. No environment variables required

`render.yaml` is included for Blueprint deploys.

## Tech

- TypeScript
- Vite 6
- PixiJS 8 (WebGL 2D)
- IndexedDB saves + JSON export

## License

TBD.
