import './styles.css';
import * as THREE from 'three';
import { CONFIG, QUALITY_PRESETS } from './game/config.js';
import { World } from './game/World.js';
import { Effects } from './game/Effects.js';
import { AudioManager } from './game/Audio.js';
import { Input, detectTouchMode } from './game/Input.js';
import { Game } from './game/Game.js';
import { UI } from './ui/UI.js';

function pickQualityName(touch) {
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

function boot() {
  const ui = new UI();
  const canvas = document.getElementById('game-canvas');
  try {
    const touchDetected = detectTouchMode();
    const qualityName = pickQualityName(touchDetected);
    const preset = { ...QUALITY_PRESETS[qualityName] };
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: preset.antialias,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    start(ui, canvas, renderer, preset, qualityName, touchDetected);
  } catch (err) {
    console.error('[Monsoon Rush] Failed to start:', err);
    ui.showBootError(
      'This game needs WebGL. Open it in a recent version of Chrome on Android or on desktop, then reload.'
    );
  }
}

function start(ui, canvas, renderer, preset, qualityName, touchDetected) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = preset.shadows !== false;
  renderer.shadowMap.type = preset.antialias ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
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

  const world = new World(scene, renderer, preset);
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

  // Start in the living menu diorama.
  game.enterMenu(false);

  // ------------------------------------------------------------------
  // Responsive sizing and adaptive resolution for mobile GPUs
  // ------------------------------------------------------------------
  const basePixelRatio = Math.min(window.devicePixelRatio || 1, preset.pixelRatio);
  let resolutionScale = 1.0;
  const minScale = qualityName === 'high' ? 0.68 : 0.62;

  function applySize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(basePixelRatio * resolutionScale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', applySize);
  window.addEventListener('orientationchange', () => {
    // Some Android browsers settle the viewport one tick later.
    setTimeout(applySize, 180);
  });
  applySize();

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

  function frame(now) {
    requestAnimationFrame(frame);
    let realDt = (now - last) / 1000;
    last = now;
    if (!(realDt > 0)) realDt = 0.016;
    let dt = realDt;
    if (dt > 5) dt = 0.016; // returned from a long background pause
    if (dt > 0.05) dt = 0.05;

    game.update(dt);
    renderer.render(scene, camera);
    frameCount += 1;
    if (frameCount > 2) adapt(realDt);
  }

  // Let the boot screen paint, then reveal the menu as the boot overlay fades.
  requestAnimationFrame(() => {
    renderer.render(scene, camera);
    requestAnimationFrame(() => {
      renderer.render(scene, camera);
      last = performance.now();
      requestAnimationFrame(frame);
      ui.hideBoot();
      ui.showMenu();
      game.menuTime = 0;
    });
  });

  // Debug handle for automated checks and tuning.
  window.__MONSOON_RUSH__ = { game, world, renderer, camera, scene, input, ui, qualityName, preset };
  console.info(
    `[Monsoon Rush] Ready · quality=${qualityName} · touch=${touchDetected} · drawCalls=${renderer.info.render.calls}`
  );
}

boot();
