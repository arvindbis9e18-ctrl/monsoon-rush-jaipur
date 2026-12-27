# MONSOON RUSH: JAIPUR

A 3D rooftop arena shooter set above the Pink City. You lead the **Marigold** crew
(you + Meera + Arjun) against the **Monsoon** crew (Ratan + Zoya + Vikram) on a
Jaipur palace terrace at dusk.

Built with **Three.js**, **Vite**, plain **JavaScript**, **HTML** and **CSS**.
All art, textures, lighting, UI and sounds are generated in code — there are no
external image, model or audio files to download.

This is **Phase 1**: a complete offline, single-player-vs-bots match. Online
multiplayer is not included yet.

## Features

- 3D Jaipur rooftop arena with a Hawa Mahal backdrop, central chhatri pavilion,
  bazaar stalls, jaali screen walls, crates, planters, marigold garlands, kites,
  boats, a lake, skyline havelis and a live menu camera.
- Third-person player with walk, sprint, jump (you can jump onto crates and low
  props), over-the-shoulder aim, hitscan rifle, recoil and reload.
- Five AI bots: 2 allies and 3 enemies. Bots pick targets, use line-of-sight,
  path-find with a navigation grid, strafe, fire in bursts, reload, respawn,
  and get stuck unstuck automatically.
- Health, spawn shield, 24-round magazine, reserve ammo, reload, elimination
  ammo bonus and an emergency field resupply when completely empty.
- Team score, 3:00 match timer, first to 20 eliminations, sudden death if the
  clock runs out while tied.
- Main menu, pause screen, Restart Match, Play Again, Main Menu, Victory screen
  and Defeat screen.
- Mobile controls and layout for Android: floating joystick, swipe aim, FIRE,
  JUMP, SPRINT toggle and RELOAD. Safe-area support for notched screens.
- Responsive graphics: quality is picked from the device, and the 3D resolution
  drops automatically if the frame rate stays low, then recovers when possible.

## Requirements

- Node.js **20.19 or newer** (Node 22 LTS is a good choice) and npm.
- A modern browser with WebGL: Chrome on Android, or Chrome / Edge / Firefox on
  desktop.
- For Android testing: the phone and the computer must be on the same Wi-Fi
  network, or connected by USB with `adb`.

## Run on a computer

```bash
npm install
npm run dev
```

Open the printed **Local** address, usually `http://localhost:5173/`.
Click **PLAY MATCH**. On desktop the mouse is captured for aiming; press `Esc`
to pause and release it.

To test the touch layout on a computer, open
`http://localhost:5173/?touch=1` (use a phone-sized window or device toolbar).

Production build:

```bash
npm run build
npm run preview
```

`npm run build` writes the static site to `dist/`. `npm run preview` serves it at
`http://localhost:4173/`.

## Run on Android — exact steps

Phase 1 is a web build. It runs in Chrome on Android; there is no APK yet.

### Option A — same Wi-Fi (no extra tools)

1. Install Node.js 20.19+ on the computer.
2. Open a terminal in this project folder.
3. Run:

   ```bash
   npm install
   npm run dev
   ```

4. Look at the Vite output. It prints two addresses:

   ```text
   ➜  Local:   http://localhost:5173/
   ➜  Network: http://192.168.1.23:5173/
   ```

   `192.168.1.23` is an example. Use the **Network** address printed on your
   computer.
5. Connect the Android phone and the computer to the **same Wi-Fi**.
6. On the phone, open **Chrome** and type the Network address exactly, for
   example `http://192.168.1.23:5173/`. Keep `http://` and the port `:5173`.
7. If the page does not load, allow **Node.js JavaScript runtime** through the
   computer's firewall for **Private networks** (Windows will usually ask the
   first time), then try again.
8. Rotate the phone to **landscape**. Tap **PLAY MATCH**. The joystick appears
   on the bottom left and the action buttons on the bottom right.

To run the optimised production build over Wi-Fi instead:

```bash
npm run build
npm run preview
```

Then open the printed **Network** address (port `4173`) on the phone.

### Option B — USB cable with adb (most reliable)

1. On the phone: open **Settings → About phone**, tap **Build number** seven
   times to enable Developer options.
2. Open **Settings → System → Developer options** and turn on **USB debugging**.
3. Connect the phone to the computer with a USB cable and tap **Allow** on the
   phone when asked to allow USB debugging.
4. Install Android SDK Platform Tools (`adb`) on the computer if needed.
5. In the project folder run:

   ```bash
   adb devices
   npm install
   npm run dev
   ```

   `adb devices` must list your phone as `device` (not `unauthorized`).
6. In a second terminal, with the dev server still running, run:

   ```bash
   adb reverse tcp:5173 tcp:5173
   ```

7. On the phone, open Chrome and go to `http://localhost:5173/`.
   Rotate to landscape and tap **PLAY MATCH**.

### Android tips

- Best view: **landscape**. In portrait the game still runs, and a small
  "rotate your phone" hint appears on narrow screens.
- Use headphones or turn the volume up for the generated sound effects
  (gunfire, hits, reload, victory/defeat stings). No audio files are downloaded.
- Low RAM / few CPU cores automatically selects the lighter graphics preset;
  you can also pick the device class by using a newer phone or Chrome.
- The game needs WebGL. If Chrome shows a WebGL error, enable hardware
  acceleration in Chrome settings or try another recent browser.

## Controls

| Action | Desktop | Android / touch |
| --- | --- | --- |
| Move | `W` `A` `S` `D` or arrow keys | Left joystick zone (place thumb anywhere in it) |
| Aim | Mouse (pointer lock) | Swipe anywhere on the 3D view |
| Shoot | Hold left mouse button | Hold **FIRE** |
| Sprint | Hold `Shift` while moving forward | Tap **SPRINT** to toggle, then push joystick forward |
| Jump | `Space` | Tap **JUMP** |
| Reload / cancel reload | `R` | Tap **RELOAD** |
| Pause | `Esc` (or browser releases the mouse) | Pause button, top right |

Desktop fallback: if the browser refuses pointer lock, hold the left mouse
button and drag to look while firing.

## Match rules

- Teams: **Marigold** (you, Meera, Arjun) vs **Monsoon** (Ratan, Zoya, Vikram).
- First team to **20 eliminations** wins, or the team ahead when the **3:00**
  clock reaches zero.
- If the score is tied at zero on the clock, **Sudden Death** starts: the next
  elimination wins the match.
- Eliminated fighters respawn after about 3 seconds (the player after about 2.6
  seconds) with a short spawn shield.
- You carry 24 rounds per magazine and 120 in reserve. Eliminations add reserve
  ammo. If you run completely empty, a field resupply arrives after a short
  delay instead of leaving you stuck.
- The HUD shows team scores, the clock, health, ammo, reload progress, a kill
  feed, enemy hit / kill markers and a respawn countdown.

## Project structure

```text
index.html                 Screens and HUD markup (menu, pause, result, touch controls)
vite.config.js             Vite config (host 0.0.0.0 for Android LAN testing)
package.json               Scripts and dependencies
src/
  main.js                  Boot, renderer, adaptive resolution, main loop
  styles.css               Responsive UI, HUD, menus, touch controls
  ui/UI.js                 DOM controller for HUD, kill feed, screens, results
  game/
    config.js              Tuning: player, bots, camera, spawns, roster, teams, quality
    Game.js                Match state machine, camera, shooting, scoring, timer, respawn
    Player.js              Player movement, jump, sprint, ammo/reload, firing input
    Bot.js                 Bot targeting, line-of-sight, navigation, bursts, reload
    Actor.js               Shared player/bot state and visuals
    Character.js           Procedural low-poly fighter rig, animation and name/health plate
    World.js               Arena, Hawa Mahal, city, props, lighting, colliders, raycasts
    NavGrid.js             Grid navigation + Dijkstra flow fields for bots
    Effects.js             Tracers, impacts, sparks, embers and dust
    Audio.js               Small WebAudio synth for all sound effects
    Input.js               Keyboard, mouse, pointer lock, joystick, swipe aim, buttons
    textures.js            Canvas-generated textures (sky, facade, floor, rangoli, jaali…)
    utils.js               Math and helpers
```

Useful commands:

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on `0.0.0.0:5173` with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves the production build on `0.0.0.0:4173` |

All gameplay numbers (speeds, damage, bot accuracy, score limit, timer, camera,
spawns, roster) live in `src/game/config.js`.

## Android performance notes

- The scene is batched: static meshes that share a material are merged at
  startup, reducing draw calls from roughly 1,100 to about 400 in the menu.
- Mobile-class devices start on the **Balanced** preset (pixel ratio cap,
  1024 shadow map, no MSAA). Low-core / low-memory devices start on **Low**
  (0.85 pixel ratio cap, no real-time shadows).
- A rolling frame-rate monitor lowers the internal resolution in steps if FPS
  stays below 36 and raises it back when FPS stays above 55.
- The game pauses itself when the tab is hidden, so switching apps does not
  burn battery.
- If your phone gets warm, close other apps and keep Chrome in the foreground.
  Avoid using "Desktop site" mode on the phone.

## Phase 1 limits

- No online multiplayer, matchmaking, accounts, chat or leaderboards.
- One arena and one 3v3 ruleset.
- Bots are intentionally arcade-style, not tournament-level AI.
- No installable APK / Play Store package in this phase. To make one later,
  wrap the `dist/` output with a tool such as Capacitor and build it in Android
  Studio; that is outside Phase 1.
