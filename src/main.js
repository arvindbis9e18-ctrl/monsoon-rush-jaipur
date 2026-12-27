import './styles.css';
import * as THREE from 'three';
import { CONFIG, QUALITY_PRESETS } from './game/config.js';
import { World } from './game/World.js';
import { Effects } from './game/Effects.js';
import { AudioManager } from './game/Audio.js';
import { Input, detectTouchMode } from './game/Input.js';
import { Game } from './game/Game.js';
import { UI } from './ui/UI.js';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function pickQualityName(touch) {
  try {
    const requested = new URLSearchParams(window.location.search).get('quality');
    if (requested && QUALITY_PRESETS[requested]) return requested;
  } catch (err) {
    /* ignore URL parsing issues */
  }
  const mq = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
  const mobileLike = touch || mq;
  const cores = navigator.hardwareConcurrency || 8;
  const memory = navigator.deviceMemory || 8;
  if (!mobileLike) {
    return cores <= 4 || memory <= 4 ? 'medium' : 'high';
  }
  if (cores <= 4 || memory <= 3) return 'low';
  return 'medium';
}

async function boot() {
  const ui = new UI();
  const canvas = document.getElementById('game-canvas');
  const touchDetected = detectTouchMode();
  document.body.classList.toggle('touch-mode', touchDetected);
  const qualityName = pickQualityName(touchDetected);
  const preset = { ...QUALITY_PRESETS[qualityName] };
  ui.setBootQuality(`3 V 3 · ${preset.label.toUpperCase()} GRAPHICS`);

  try {
    ui.setBootProgress(4, 'Starting the 3D engine…');
    await nextFrame();

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: preset.antialias,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
      });
    } catch (err) {
      console.error('[Monsoon Rush] WebGL unavailable:', err);
      ui.showBootError(
        'This game needs WebGL. Open it in a recent version of Chrome on Android or on desktop, then reload.'
      );
      return;
    }

    await start(ui, canvas, renderer, preset, qualityName, touchDetected);
  } catch (err) {
    console.error('[Monsoon Rush] Failed to start:', err);
    ui.showBootError('Something went wrong while building the rooftops. Reload the page and try again.');
  }
}

async function start(ui, canvas, renderer, preset, qualityName, touchDetected) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = preset.shadows !== false;
  // Mobile keeps one baked shadow map (cheap). High-end desktop updates it live.
  renderer.shadowMap.type = preset.dynamicShadows ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
  renderer.shadowMap.autoUpdate = !!preset.dynamicShadows;
  renderer.shadowMap.needsUpdate = preset.shadows !== false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    CONFIG.CAMERA.fov,
    window.innerWidth / Math.max(1, window.innerHeight),
    CONFIG.CAMERA.near,
    CONFIG.CAMERA.far
  );
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // ------------------------------------------------------------------
  // Responsive sizing and adaptive resolution for mobile GPUs
  // ------------------------------------------------------------------
  const basePixelRatio = Math.min(window.devicePixelRatio || 1, preset.pixelRatio);
  let resolutionScale = 1.0;
  const minScale = qualityName === 'high' ? 0.68 : qualityName === 'medium' ? 0.66 : 0.8;
  let pausedRedraw = true;

  function applySize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(basePixelRatio * resolutionScale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pausedRedraw = true;
  }
  window.addEventListener('resize', applySize);
  window.addEventListener('orientationchange', () => {
    // Some Android browsers settle the viewport a tick or two later.
    setTimeout(applySize, 60);
    setTimeout(applySize, 260);
  });
  applySize();

  const report = async (percent, message) => {
    ui.setBootProgress(percent, message);
    await nextFrame();
  };

  // World.build yields between stages so the loading bar can paint.
  const world = new World(scene, renderer, preset);
  await world.build(report);

  await report(78, 'Waking the rival crews…');
  const effects = new Effects(scene);
  const audio = new AudioManager();

  let game = null;
  const input = new Input(canvas, {
    onPauseRequest: () => {
      if (game) game.pause(true);
    },
    onFirstAim: () => ui.markLookHintUsed(),
  });
  input.setTouchMode(touchDetected);

  game = new Game({ scene, camera, renderer, canvas, ui, input, effects, audio, world });

  input.bindTouch({
    moveZone: document.getElementById('move-zone'),
    joystickBase: document.getElementById('joystick-base'),
    joystickKnob: document.getElementById('joystick-knob'),
    fireBtn: document.getElementById('btn-fire'),
    jumpBtn: document.getElementById('btn-jump'),
    sprintBtn: document.getElementById('btn-sprint'),
    reloadBtn: document.getElementById('btn-reload'),
  });

  ui.bindHandlers({
    onPlay: () => game.startMatch(),
    onResume: () => game.resume(),
    onRestart: () => game.restartMatch(),
    onPause: () => game.pause(),
    onMenu: () => {
      audio.unlock();
      audio.click();
      game.enterMenu();
    },
  });

  // Touch aim-speed slider in the pause panel.
  const aimSlider = document.getElementById('aim-sensitivity');
  const aimOutput = document.getElementById('aim-sensitivity-value');
  const syncAimSlider = () => {
    const value = input.getTouchAimScale();
    if (aimSlider) aimSlider.value = String(value);
    if (aimOutput) aimOutput.textContent = `${value.toFixed(1)}×`;
  };
  if (aimSlider) {
    syncAimSlider();
    aimSlider.addEventListener('input', () => {
      input.setTouchAimScale(parseFloat(aimSlider.value));
      syncAimSlider();
    });
  }

  // Start in the living menu diorama.
  game.enterMenu(false);

  await report(86, 'Warming up shaders and light…');
  try {
    if (typeof renderer.compileAsync === 'function') await renderer.compileAsync(scene, camera);
    else renderer.compile(scene, camera);
  } catch (err) {
    try {
      renderer.compile(scene, camera);
    } catch (err2) {
      /* first render will compile */
    }
  }

  await report(96, 'Opening the rooftops of Jaipur…');
  renderer.render(scene, camera);

  // Rolling frame-rate monitor: lowers the 3D resolution on slow devices and
  // raises it again when there is headroom.
  let perfFrames = 0;
  let perfElapsed = 0;
  let goodWindows = 0;

  function adapt(realDt) {
    if (realDt <= 0 || realDt > 0.6) return; // ignore tab-switch gaps
    perfElapsed += realDt;
    perfFrames += 1;
    if (perfElapsed < 2.0) return;
    const fps = perfFrames / perfElapsed;
    perfFrames = 0;
    perfElapsed = 0;
    if (fps < 36 && resolutionScale > minScale + 0.001) {
      resolutionScale = Math.max(minScale, resolutionScale - 0.12);
      goodWindows = 0;
      applySize();
    } else if (fps > 55 && resolutionScale < 0.999) {
      goodWindows += 1;
      if (goodWindows >= 2) {
        resolutionScale = Math.min(1, resolutionScale + 0.06);
        goodWindows = 0;
        applySize();
      }
    } else {
      goodWindows = 0;
    }
  }

  // ------------------------------------------------------------------
  // Main loop
  // ------------------------------------------------------------------
  let last = performance.now();
  let frameCount = 0;
  let firstRealFrame = true;

  function frame(now) {
    requestAnimationFrame(frame);
    let realDt = (now - last) / 1000;
    last = now;
    if (!(realDt > 0)) realDt = 0.016;
    let dt = realDt;
    if (dt > 5) dt = 0.016; // returned from a long background pause
    if (dt > 0.05) dt = 0.05;

    game.update(dt);

    // No need to redraw a frozen scene behind the pause panel.
    if (game.state === 'paused') {
      if (pausedRedraw) {
        renderer.render(scene, camera);
        pausedRedraw = false;
      }
      return;
    }
    pausedRedraw = true;

    renderer.render(scene, camera);
    frameCount += 1;
    if (firstRealFrame) {
      firstRealFrame = false;
      perfFrames = 0;
      perfElapsed = 0;
      return;
    }
    if (frameCount > 2) adapt(realDt);
  }

  // Final warm-up render, then reveal the menu as the boot overlay fades.
  requestAnimationFrame(() => {
    renderer.render(scene, camera);
    requestAnimationFrame(() => {
      renderer.render(scene, camera);
      ui.setBootProgress(100, 'Ready on the rooftops!');
      last = performance.now();
      ui.hideBoot();
      ui.showMenu();
      game.menuTime = 0;
      requestAnimationFrame(frame);
    });
  });

  // Debug handle for automated checks and tuning.
  window.__MONSOON_RUSH__ = {
    game,
    world,
    renderer,
    camera,
    scene,
    input,
    ui,
    qualityName,
    preset,
    touchDetected,
  };
  console.info(
    `[Monsoon Rush] Ready · quality=${qualityName} · touch=${touchDetected} · drawCalls=${renderer.info.render.calls}`
  );
}

boot();
