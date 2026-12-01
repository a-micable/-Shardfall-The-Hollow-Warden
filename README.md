# Shardfall: The Hollow Warden

A 3D action-platformer that runs in the browser, built with Three.js. You play Kip, a small brass-hearted automaton with a staff and jet boots. Explore the Shattered Isles, recover the sky-shards, rescue the lost bots, then face the Warden in his arena.

Everything is generated in code: models, sky, clouds, sound effects and music. There are no asset files.

## Play

Open `index.html` in a desktop browser. It's a single self-contained file (about 680 KB).

To host it on GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / root**.

## Controls

| Action | Keyboard / mouse |
|---|---|
| Move · camera | WASD · mouse |
| Jump / hold to hover | Space (jump again on landing for a triple jump) |
| Light combo · air spin | Left click |
| Charged heavy (spends Focus) | Hold right click |
| Dodge roll · sprint | Shift tap · Shift hold |
| Long jump · ground pound | C + Space while running · C in midair |
| Lock-on | Q / middle click |
| Throw disc · rest at shrine | E |
| Flask · Immobilize spell | R · F |
| Mute · quality · pause | M · O · Esc |

Gamepads are supported. There are no touch controls yet.

## What's in it

- **Souls-style combat:** stamina, dodge rolls with brief invulnerability, lock-on, posture breaks, healing flasks, shrines that heal you and respawn enemies, coins dropped on death that you can recover
- **Focus and spells:** charged heavy attacks powered by Focus, perfect dodges that slow time, deflecting projectiles, an Immobilize spell
- **Platforming:** triple jump, long jump, ground pound, stomping enemies, a throwable disc you can jump off in midair, jet-boot hover
- **World:** five areas (hub, autumn grove, crumbling tower, ruins, sky race), 4 shards, 6 rescue bots, bounce pads, moving and crumbling platforms, a spinning sweeper
- **Boss:** a two-phase Warden with telegraphed sweeps, delayed slams, charges, shockwaves you jump over, leap attacks and fireball volleys

## Build from source

Requires Node.js and Python 3.

```bash
npm install
npm run build   # bundles src/ with esbuild and inlines it into index.html
```

## Project layout

```
src/main.js      renderer, post-processing, camera, game-state flow, main loop
src/player.js    player model, movement, combat, animation
src/enemies.js   Husk, Brute, Wisp, projectiles, shockwaves, spawning
src/boss.js      The Hollow Warden
src/world.js     level layout, sky, islands, interactive objects
src/physics.js   cylinder-vs-platform collision
src/fx.js        particles, screen shake, floating text
src/audio.js     synthesized SFX and adaptive music
src/input.js     keyboard, mouse, gamepad
src/ui.js        HUD and in-world overlay
template.html    page shell, HUD and menus
build.py         bundles and inlines the game into index.html
```
