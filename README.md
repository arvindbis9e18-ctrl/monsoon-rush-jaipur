# MONSOON RUSH: JAIPUR

A 3D rooftop arena shooter set above the Pink City. You lead the **Marigold** crew
(you + Meera + Arjun) against the **Monsoon** crew (Ratan + Zoya + Vikram) on a
Jaipur palace terrace at dusk.

**Play now:** https://arvindbis9e18-ctrl.github.io/monsoon-rush-jaipur/

Built with **Three.js**, **Vite**, plain **JavaScript**, **HTML** and **CSS**.
All art, textures, lighting, UI and sounds are generated in code. There are no
external image, model or audio files to download.

This is **Phase 1 plus the Android testing update**: a complete offline,
single-player-vs-bots match, tuned for mobile browsers. Online multiplayer is
not included yet.

## What is new for Android testing

- A clear **loading screen** with real build stages and a progress bar from 4% to
  100%. Its critical styles are inline in `index.html`, so it paints before the
  game code loads, even on a slow phone connection.
- **Landscape support:** a web app manifest requests landscape and fullscreen.
  On touch devices, tapping **PLAY MATCH** or **RESUME** asks the browser for
  fullscreen and tries to lock the screen to landscape. A short rotate hint
  shows in portrait during play and fades after 8 seconds.
- **360px layout fixes:** the HUD moves the health and ammo cards under the
  score bar on narrow screens, so the joystick and action buttons stay clear.
  Tested at **360×740 portrait** and **740×360 landscape** with no overlapping
  HUD elements, no clipping and no off-screen controls.
- **Better touch controls:** floating joystick with pointer capture, a slightly
  wider movement ring, multi-touch aim while holding FIRE, a pulsing RELOAD
  button when the magazine is empty, and an **Aim Speed** slider in the pause
  screen (saved in the browser).
- **Android rendering work:** simplified mobile quality presets, one baked
  shadow map on mobile, no real-time shadows on fighters, merged and frozen
  static geometry, cheaper materials on touch, and no live backdrop blur over
  the 3D canvas on phones. See [Android performance](#android-performance).
- **Screen wake lock:** touch matches ask the browser to keep the screen awake.
  The game still pauses itself when the tab goes to the background.
- **GitHub Pages deployment:** a workflow builds and publishes the game
  automatically on every push to `main`.

## Features

- 3D Jaipur rooftop arena with a Hawa Mahal backdrop, central chhatri pavilion,
  bazaar stalls, jaali stone-lattice walls, crates, planters, marigold garlands,
  kites, boats, water, skyline havelis and a live menu camera.
- Third-person player with walk, sprint, jump (you can jump onto crates and low
  props), over-the-shoulder aim, hitscan rifle, recoil and reload.
- Five AI bots: 2 allies and 3 enemies. Bots pick targets, use line of sight,
  path-find with a navigation grid, strafe, fire in bursts, reload, respawn,
  and get unstuck automatically.
- Health, spawn shield, 24-round magazine, reserve ammo, reload, elimination
  ammo bonus and an emergency field resupply when completely empty.
- Team score, 3:00 match timer, first to 20 eliminations, sudden death if the
  clock runs out while tied.
- Main menu, pause screen, Restart Match, Play Again, Main Menu, Victory screen
  and Defeat screen.
- Desktop keyboard and mouse controls, plus a complete touch HUD.

## Play on Android — exact steps

Phase 1 is a web build. It runs in Chrome on Android. There is no APK yet.

### Option A — public GitHub Pages URL (easiest)

1. On the Android phone, open **Chrome**.
2. Go to **https://arvindbis9e18-ctrl.github.io/monsoon-rush-jaipur/**.
3. Wait for the loading screen to reach 100% and the main menu to appear.
4. Turn the phone to **landscape**.
5. Tap **PLAY MATCH**.
   Chrome enters fullscreen and asks the page to lock landscape. If the browser
   does not lock orientation, keep the phone sideways; the layout works in both
   orientations.
6. The first tap also unlocks sound. Turn the volume up or use headphones.

To keep the game on the home screen, open Chrome's menu and choose **Add to Home
screen** (or **Install app**). The manifest asks for fullscreen and landscape
when launched from the home screen.

Useful test URL switches:

- `?quality=low` — lighter graphics (no shadows, 0.75 pixel ratio cap).
- `?quality=medium` — Balanced graphics (baked shadows, 1.0 pixel ratio cap).
- `?quality=high` — full effects, best on a desktop GPU.
- `?touch=1` — force the touch controls on any device (useful for desktop
  testing in a phone-sized window).
- `?immersive=0` — skip the fullscreen and landscape request (for automated
  tests or browsers that dislike fullscreen).

Example:
`https://arvindbis9e18-ctrl.github.io/monsoon-rush-jaipur/?quality=low`

If Chrome shows a WebGL error, enable hardware acceleration in Chrome or try a
recent Chrome update. If the page is slow on an older phone, reload with
`?quality=low`. If the screen turns off during a long match, check that Chrome
is allowed to keep the screen awake (wake lock needs a secure HTTPS page and
Chrome 84 or newer).

### Option B — same Wi-Fi from a computer (development)

1. Install Node.js 20.19 or newer (Node 22 LTS is a good choice) on the computer.
2. In the project folder run:

   ```bash
   npm install
   npm run dev
   ```

3. The terminal prints a **Network** address, for example
   `http://192.168.1.23:5173/`.
4. Connect the phone and the computer to the same Wi-Fi.
5. Open Chrome on the phone and enter the Network address exactly.
6. If it does not load, allow **Node.js JavaScript runtime** through the
   computer's firewall for **Private networks**.
7. Rotate to landscape and tap **PLAY MATCH**.

To test the production build over Wi-Fi, run `npm run build`, then
`npm run preview`, and open the printed Network address (port `4173`).

### Option C — USB cable with adb (most reliable for development)

1. On the phone, enable **Developer options** and **USB debugging**.
2. Connect the phone by USB and tap **Allow** on the phone.
3. In the project folder run:

   ```bash
   adb devices
   npm install
   npm run dev
   ```

4. In a second terminal run:

   ```bash
   adb reverse tcp:5173 tcp:5173
   ```

5. Open `http://localhost:5173/` in Chrome on the phone.
6. Rotate to landscape and tap **PLAY MATCH**.

## Controls

| Action | Desktop | Android / touch |
| --- | --- | --- |
| Move | `W` `A` `S` `D` or arrow keys | Left joystick zone (place your thumb anywhere in it) |
| Aim | Mouse (pointer lock) | Swipe the 3D view with your right thumb |
| Shoot | Hold left mouse button | Hold **FIRE** (you can swipe-aim with another finger while firing) |
| Sprint | Hold `Shift` while moving forward | Tap **SPRINT** to toggle, then push the joystick forward |
| Jump | `Space` | Tap **JUMP** |
| Reload / cancel reload | `R` | Tap **RELOAD** (the button pulses when the magazine is empty) |
| Aim speed | Mouse sensitivity is fixed | Pause → **AIM SPEED** slider (0.5× to 1.8×) |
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

## Landscape support and phone layout

- `public/manifest.webmanifest` sets `"display": "fullscreen"` and
  `"orientation": "landscape"`. This applies when the game is installed to the
  home screen.
- `Game.requestImmersive()` asks for fullscreen and calls
  `screen.orientation.lock('landscape')` when the match starts or resumes on a
  touch device. Unsupported browsers simply ignore it.
- Both orientations are playable:
  - **Portrait (360×740):** score bar at the top, health and ammo cards below
    it, rotate hint and swipe hint underneath, joystick at the bottom left,
    action buttons at the bottom right.
  - **Landscape (740×360):** same compact top HUD, wider view, buttons on the
    bottom corners, rotate hint hidden.
- Safe-area insets (`viewport-fit=cover` plus CSS environment variables) keep
  the HUD and controls away from notches and rounded corners.
- The page prevents pull-to-refresh, double-tap zoom and long-press menus on the
  game surface.

## Android performance

All numbers here were measured in the cloud test browser, which uses software
WebGL. They are not hardware FPS numbers.

| Preset | Pick condition | Pixel ratio cap | Shadows | Extras |
| --- | --- | --- | --- | --- |
| **Low** | Touch device with ≤4 CPU threads or ≤3 GB RAM, or `?quality=low` | 0.75 | Off | 1× anisotropy, 45 petals, no extra point light |
| **Balanced** | Other touch devices, or `?quality=medium` | 1.0 | One baked 1024 map, basic filter | 2× anisotropy, 65 petals, blob shadows on fighters, no extra point light |
| **High** | Desktop, or `?quality=high` | 1.75 | 2048 map, soft filter, updated live | 8× anisotropy, 90 petals, extra point light, fighters cast real shadows |

Rendering work done for Android:

- **Static shadow map on mobile.** Balanced renders the sun shadow map once at
  load and freezes it. Fighters use a soft blob shadow instead of casting real
  shadows. Desktop High still has live character shadows.
- **Static geometry is merged and frozen.** Meshes that share a material are
  merged at load. Static local matrices are frozen so the CPU does not rebuild
  them every frame. Kite tail bows are merged into one mesh per kite.
- **Lower pixel load on phones.** Balanced caps the pixel ratio at 1.0, and Low
  at 0.75. On a 360px screen, Balanced renders at 360×740 pixels instead of
  1080×2220.
- **Adaptive resolution.** If FPS stays below 36, the internal resolution steps
  down (to 66% on Balanced, 80% on Low); it steps back up when FPS stays above
  55.
- **No live backdrop blur on touch.** Blurred HUD cards over a WebGL canvas are
  expensive on mobile GPUs, so touch and narrow layouts use solid glass panels
  instead.
- **Less fill work.** Low and Balanced skip the extra point light under the
  pavilion. Low disables shadows completely. Balanced uses the cheaper basic
  shadow filter.
- **No wasted frames while paused.** The 3D scene is not redrawn behind the
  pause panel.
- **Cheaper UI updates.** Crosshair and aim-hint classes change only when their
  state changes, not every frame.
- **Reduced draw calls.** In the 360px test, the menu rendered about 217 draw
  calls and an active match about 211, down from about 399 and 336 before this
  update.

The shader and world warm-up happens during the loading screen, so the first
seconds of play are smoother after the menu appears.

## Loading screen

- `index.html` contains inline critical CSS for `#boot`. It paints before the
  CSS and JS bundles arrive.
- `World.build()` is split into stages. Each stage yields a frame so the loading
  screen can show real progress and a message such as "Building the Hawa Mahal…"
  or "Warming up shaders and light…".
- The game warms up shaders (with `renderer.compileAsync` where supported) and
  renders the menu scene before the loading screen fades out.
- If WebGL is missing, the loading screen is replaced by a clear error panel
  with reload instructions.

## Project structure

```text
index.html                     Screens, HUD, loading screen, inline critical CSS
vite.config.js                 Vite config (base './', host 0.0.0.0 for Android LAN)
package.json                   Scripts and dependencies
public/
  manifest.webmanifest         App name, fullscreen, landscape orientation, icons
  icons/                       Generated PNG app icons (192, 512, Apple touch)
.github/workflows/deploy.yml   Builds and deploys dist/ to GitHub Pages on main
src/
  main.js                      Boot flow, loading progress, renderer, adaptive resolution, loop
  styles.css                   Responsive UI, HUD, touch controls, landscape and 360px rules
  ui/UI.js                     DOM controller for HUD, kill feed, screens, loading progress
  game/
    config.js                  Tuning plus Low / Balanced / High quality presets
    Game.js                    Match state, camera, shooting, scoring, timer, respawn, fullscreen, wake lock
    Player.js                  Player movement, jump, sprint, ammo/reload, firing
    Bot.js                     Bot targeting, line of sight, navigation, bursts, reload
    Actor.js                   Shared player/bot state and visuals
    Character.js               Low-poly fighter rig, animation, blob shadows, name/health plate
    World.js                   Arena, Hawa Mahal, city, props, lighting, colliders, staged build
    NavGrid.js                 Grid navigation and Dijkstra flow fields for bots
    Effects.js                 Tracers, impacts, sparks, embers and dust
    Audio.js                   Small WebAudio synth for all sound effects
    Input.js                   Keyboard, mouse, joystick, swipe aim, touch buttons, aim speed
    textures.js                Canvas-generated textures
    utils.js                   Math and helpers
```

Useful commands:

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on `0.0.0.0:5173` with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves the production build on `0.0.0.0:4173` |

All gameplay numbers (speeds, damage, bot accuracy, score limit, timer, camera,
spawns, roster) live in `src/game/config.js`. Graphics presets live in the same
file under `QUALITY_PRESETS`.

## GitHub Pages deployment

- `vite.config.js` uses `base: './'`, so every script, stylesheet, icon and
  manifest link works from the project subpath `/monsoon-rush-jaipur/`.
- `.github/workflows/deploy.yml` runs on every push to `main` (and can be run
  manually):
  1. Checks out the code and installs Node.js 22.
  2. Runs `npm ci` and `npm run build`.
  3. Uploads `dist/` with `actions/upload-pages-artifact`.
  4. Deploys with `actions/deploy-pages`.
- Repository setup: **Settings → Pages → Build and deployment → Source:
  GitHub Actions**. That is already enabled for this repository.
- Public URL: **https://arvindbis9e18-ctrl.github.io/monsoon-rush-jaipur/**
- After a push to `main`, open the **Actions** tab and wait for the
  "Deploy to GitHub Pages" run to finish before reloading the public URL.

## Checks and limits

Checked before publishing:

- `npm run build` passes on the latest code.
- Loading screen: inline critical styles paint before JS; progress logged all 13
  stages from 4% to 100% and faded into the menu.
- **360×740 portrait, touch:** menu fits with no horizontal scroll; in play, the
  score bar, vitals, rotate hint, swipe hint, joystick and four action buttons
  have no overlaps or clipping. Joystick, FIRE, JUMP, SPRINT, RELOAD, swipe aim,
  pause, aim-speed slider and resume were tested.
- **740×360 landscape, touch:** no overlaps or off-screen controls; swipe-aim
  while holding FIRE works; pause panel fits without scrolling.
- **Desktop:** High quality loads; movement, sprint and mouse fire work. Balanced
  quality removes live fighter shadows and uses blob shadows and a static shadow
  map.
- Real Android hardware FPS was **not** measured. The cloud test browser uses
  software rendering and is much slower than a phone GPU. Please test on your
  target phones and report the phone model and `?quality=` setting if a device
  feels slow.

Phase 1 limits:

- No online multiplayer, matchmaking, accounts, chat or leaderboards.
- One arena and one 3v3 ruleset.
- Bots are intentionally arcade-style, not tournament-level AI.
- No installable APK / Play Store package yet. The game is a web app and can be
  added to the home screen. For a native APK later, wrap the `dist/` output with
  a tool such as Capacitor and build it in Android Studio; that is outside this
  phase.
- No offline service worker is included; the first load needs a network
  connection.
