import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp, damp, formatClock, formatDuration, rand } from './utils.js';
import { Player } from './Player.js';
import { Bot } from './Bot.js';

const _aimOrigin = new THREE.Vector3();
const _aimDir = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _end = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _losStart = new THREE.Vector3();
const _botAim = new THREE.Vector3();
const _botDir = new THREE.Vector3();
const _basisRight = new THREE.Vector3();
const _basisUp = new THREE.Vector3();
const _lookAt = new THREE.Vector3();

function raySphere(origin, dir, cx, cy, cz, radius) {
  const ox = origin.x - cx;
  const oy = origin.y - cy;
  const oz = origin.z - cz;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0.05 ? t : null;
}

/**
 * Match controller. States: boot | menu | playing | paused | ended.
 */
export class Game {
  constructor({ scene, camera, renderer, canvas, ui, input, effects, audio, world }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.canvas = canvas;
    this.ui = ui;
    this.input = input;
    this.effects = effects;
    this.audio = audio;
    this.world = world;

    this.state = 'boot';
    this.time = 0;
    this.ambientTime = 0;
    this.matchElapsed = 0;
    this.timeLeft = CONFIG.MATCH_TIME;
    this.scores = [0, 0];
    this.suddenDeath = false;
    this.resultTime = 0;
    this.menuTime = 0;
    this.snapCamera = true;
    this.wasPointerLocked = false;
    this.lockChangeAt = 0;
    this.touchMode = input.touchMode;

    // Build roster: player + five bots.
    this.actors = [];
    this.bots = [];
    const homeOrder = [1, 0, 2];
    const teamCounts = [0, 0];
    CONFIG.ROSTER.forEach((def, index) => {
      const actor = def.isPlayer ? new Player(this, def, index) : new Bot(this, def, index);
      const t = actor.team;
      actor.homeIndex = homeOrder[teamCounts[t] % homeOrder.length];
      teamCounts[t] += 1;
      this.actors.push(actor);
      if (actor.isBot) this.bots.push(actor);
      if (actor.isPlayer) this.player = actor;
    });

    // Pointer lock pauses the match on desktop when the browser releases it.
    document.addEventListener('pointerlockchange', () => this.onPointerLockChange());
    document.addEventListener('pointerlockerror', () => {
      // Drag-to-look and click-to-shoot still work without pointer lock.
    });

    this.wakeLock = null;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.releaseWakeLock();
        if (this.state === 'playing') this.pause(true);
      } else if (this.state === 'playing') {
        this.requestWakeLock();
      }
    });

    this.input.onPauseRequest = () => this.pause();
    this.camera.rotation.order = 'YXZ';
  }

  /* ------------------------------------------------------------------ */
  /* State transitions                                                  */
  /* ------------------------------------------------------------------ */

  /** On phones, go fullscreen and ask for landscape when the match starts. */
  requestImmersive() {
    if (!this.touchMode || document.fullscreenElement) return;
    try {
      if (new URLSearchParams(window.location.search).get('immersive') === '0') return;
    } catch (err) {
      /* ignore URL parsing issues */
    }
    const el = document.getElementById('app') || document.documentElement;
    if (!el.requestFullscreen) return;
    try {
      const res = el.requestFullscreen({ navigationUI: 'hide' });
      const lockLandscape = () => {
        try {
          if (screen.orientation && typeof screen.orientation.lock === 'function') {
            const p = screen.orientation.lock('landscape');
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        } catch (err) {
          /* orientation lock not supported: the rotate hint covers this */
        }
      };
      if (res && typeof res.then === 'function') res.then(lockLandscape).catch(() => {});
      else lockLandscape();
    } catch (err) {
      /* fullscreen unavailable: keep playing in the browser tab */
    }
  }

  exitImmersive() {
    if (!this.touchMode || !document.fullscreenElement) return;
    try {
      const p = document.exitFullscreen();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (err) {
      /* ignore */
    }
  }

  /** Keep the screen awake during a touch match when the browser allows it. */
  async requestWakeLock() {
    if (!this.touchMode || !navigator.wakeLock) return;
    if (this.wakeLock && !this.wakeLock.released) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
      this.wakeLock.addEventListener('release', () => {
        this.wakeLock = null;
      });
    } catch (err) {
      this.wakeLock = null;
    }
  }

  releaseWakeLock() {
    try {
      if (this.wakeLock) {
        const p = this.wakeLock.release();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (err) {
      /* ignore */
    }
    this.wakeLock = null;
  }

  enterMenu(showMenu = true) {
    this.state = 'menu';
    this.exitImmersive();
    this.releaseWakeLock();
    this.exitPointerLock();
    this.input.setEnabled(false);
    this.effects.clear();
    this.ui.clearFeed();
    this.ui.hideResult();
    this.ui.hidePause();
    this.ui.hideHud();
    this.ui.showTouch(false);
    if (showMenu) this.ui.showMenu();

    this.time = 0;
    this.timeLeft = CONFIG.MATCH_TIME;
    this.scores = [0, 0];
    this.suddenDeath = false;
    this.matchElapsed = 0;
    this.menuTime = 0;
    this.placeActorsAtHome(0);
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
    this.updateMenuCamera(0);
  }

  placeActorsAtHome(now) {
    for (const a of this.actors) {
      const spawn = CONFIG.SPAWNS[a.team][a.homeIndex];
      if (a.isPlayer) a.reset(spawn, now);
      else a.reset(spawn, now, a.homeIndex);
      a.spawnProtectUntil = 0;
      a.character.root.position.copy(a.pos);
      a.character.root.rotation.y = a.yaw;
      a.character.setVisible(true);
    }
  }

  resetMatch() {
    this.time = 0;
    this.timeLeft = CONFIG.MATCH_TIME;
    this.scores = [0, 0];
    this.suddenDeath = false;
    this.matchElapsed = 0;
    this.effects.clear();
    this.ui.clearFeed();
    this.ui.resetTransient();
    this.input.clear();

    for (const a of this.actors) {
      a.kills = 0;
      a.deaths = 0;
      a.shotsFired = 0;
      a.shotsHit = 0;
      a.lastShotTime = -10;
      a.lastDamageTime = -10;
      const spawn = CONFIG.SPAWNS[a.team][a.homeIndex];
      if (a.isPlayer) a.reset(spawn, 0);
      else a.reset(spawn, 0, a.homeIndex);
      a.character.root.position.copy(a.pos);
      a.character.root.rotation.y = a.yaw;
      a.character.setVisible(true);
    }
    this.snapCamera = true;
    this.camera.fov = CONFIG.CAMERA.fov;
    this.camera.updateProjectionMatrix();
  }

  startMatch() {
    this.audio.unlock();
    this.audio.click();
    this.touchMode = this.input.detectTouch();
    this.input.setTouchMode(this.touchMode);
    this.resetMatch();
    this.state = 'playing';
    this.ui.hideMenu();
    this.ui.resetForMatch(this.touchMode);
    this.ui.showTouch(this.touchMode);
    this.ui.showHud();
    this.input.setEnabled(true);
    this.requestPointerLock();
    this.requestImmersive();
    this.requestWakeLock();
    this.updateCamera(0, true);
    this.snapCamera = false;
  }

  requestPointerLock() {
    if (this.touchMode) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (err) {
      /* pointer lock unavailable: drag look + click shoot fallback */
    }
  }

  exitPointerLock() {
    try {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } catch (err) {
      /* ignore */
    }
  }

  onPointerLockChange() {
    const locked = document.pointerLockElement === this.canvas;
    if (locked) {
      this.wasPointerLocked = true;
      this.lockChangeAt = performance.now();
    } else {
      // Ignore the unlock event we triggered ourselves while pausing/ending.
      if (
        this.state === 'playing' &&
        !this.touchMode &&
        this.wasPointerLocked &&
        performance.now() - this.lockChangeAt > 80
      ) {
        this.pause(true);
      }
    }
  }

  pause(auto = false) {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.releaseWakeLock();
    this.input.setEnabled(false);
    this.exitPointerLock();
    this.ui.showTouch(false);
    const status = this.suddenDeath
      ? 'SUDDEN DEATH'
      : `${formatClock(this.timeLeft)} LEFT`;
    this.ui.showPause(
      `${CONFIG.TEAMS[0].name} ${this.scores[0]} — ${this.scores[1]} ${CONFIG.TEAMS[1].name} · ${status}`
    );
    if (auto) this.ui.setPauseAutoNote(auto);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.audio.unlock();
    this.audio.click();
    this.state = 'playing';
    this.ui.hidePause();
    this.ui.showTouch(this.touchMode);
    this.input.setEnabled(true);
    this.input.clear();
    this.requestPointerLock();
    this.requestImmersive();
    this.requestWakeLock();
  }

  restartMatch() {
    this.audio.unlock();
    this.audio.click();
    this.touchMode = this.input.detectTouch();
    this.input.setTouchMode(this.touchMode);
    this.resetMatch();
    this.state = 'playing';
    this.ui.resetForMatch(this.touchMode);
    this.ui.showTouch(this.touchMode);
    this.ui.showHud();
    this.input.setEnabled(true);
    this.input.clear();
    this.requestPointerLock();
    this.requestImmersive();
    this.requestWakeLock();
    this.updateCamera(0, true);
    this.snapCamera = false;
  }

  /* ------------------------------------------------------------------ */
  /* Respawn helpers                                                    */
  /* ------------------------------------------------------------------ */

  pickSpawn(team, actor) {
    const spawns = CONFIG.SPAWNS[team];
    let best = spawns[actor.homeIndex || 0];
    let bestScore = -Infinity;
    for (let i = 0; i < spawns.length; i++) {
      const s = spawns[i];
      let minEnemy = 30;
      for (const a of this.actors) {
        if (!a.alive || a.team === team) continue;
        const d = Math.hypot(a.pos.x - s.x, a.pos.z - s.z);
        if (d < minEnemy) minEnemy = d;
      }
      let crowd = 0;
      for (const a of this.actors) {
        if (a === actor || !a.alive || a.team !== team) continue;
        const d = Math.hypot(a.pos.x - s.x, a.pos.z - s.z);
        if (d < 2.4) crowd += 5;
      }
      const score = Math.min(minEnemy, 24) - crowd + Math.random() * 2.2;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  respawnActor(actor) {
    const now = this.time;
    const spawn = this.pickSpawn(actor.team, actor);
    if (actor.isPlayer) {
      actor.reset(spawn, now);
      this.input.clear();
      this.snapCamera = true;
    } else {
      actor.reset(spawn, now, actor.homeIndex);
    }
    actor.character.root.position.copy(actor.pos);
    actor.character.root.rotation.y = actor.yaw;
    actor.character.setVisible(true);
    this.effects.dust(actor.pos, 8, 1.0);
    if (actor.isPlayer) this.audio.respawn();
  }

  updateRespawns(dt) {
    for (const a of this.actors) {
      if (a.alive) continue;
      a.respawnTimer -= dt;
      if (a.respawnTimer <= 0 && this.state === 'playing') {
        this.respawnActor(a);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Combat                                                             */
  /* ------------------------------------------------------------------ */

  playerShoot() {
    const P = CONFIG.PLAYER;
    const p = this.player;
    this.camera.getWorldDirection(_aimDir);
    _aimOrigin.copy(this.camera.position);
    p.shotsFired += 1;
    this.audio.shoot(true);
    this.ui.pulseShot();
    this.characterMuzzleSmoke(p);
    this.resolveShot(p, _aimOrigin, _aimDir, {
      damageBody: P.damageBody,
      damageHead: P.damageHead,
      range: P.range,
      isPlayer: true,
    });
  }

  characterMuzzleSmoke(actor) {
    const m = actor.character.getMuzzleWorld(_muzzle);
    this.effects.muzzleSmoke(m);
  }

  botShoot(bot, target) {
    const B = CONFIG.BOT;
    const now = this.time;
    bot.shotsFired += 1;
    bot.lastShotTime = now;

    // Imperfect lead on moving targets makes strafing and sprinting useful.
    const lead = 0.085 * (0.5 + 0.5 * bot.accuracy);
    const tx = target.pos.x + target.vel.x * lead;
    const ty = target.pos.y + 1.12 + (Math.random() - 0.5) * 0.22;
    const tz = target.pos.z + target.vel.z * lead;

    const ox = bot.pos.x;
    const oy = bot.pos.y + 1.48;
    const oz = bot.pos.z;
    _botDir.set(tx - ox, ty - oy, tz - oz);
    const len = _botDir.length() || 1;
    _botDir.divideScalar(len);

    // Random point in a cone around the aim line.
    _basisRight.set(-_botDir.z, 0, _botDir.x);
    if (_basisRight.lengthSq() < 1e-6) _basisRight.set(1, 0, 0);
    _basisRight.normalize();
    _basisUp.crossVectors(_basisRight, _botDir).normalize();
    const spread = bot.getAimSpread() * (target === this.player ? 1.0 : 1.08);
    const r = spread * Math.sqrt(Math.random());
    const theta = Math.random() * Math.PI * 2;
    _botDir
      .addScaledVector(_basisRight, Math.cos(theta) * r)
      .addScaledVector(_basisUp, Math.sin(theta) * r)
      .normalize();

    // Fire from just in front of the chest; resolveShot draws the tracer from the muzzle.
    _aimOrigin.set(ox + _botDir.x * 0.42, oy, oz + _botDir.z * 0.42);
    this.audio.shoot(false);
    this.resolveShot(bot, _aimOrigin, _botDir, {
      damageBody: B.damageBody,
      damageHead: B.damageHead,
      range: B.range,
      isPlayer: false,
    });
  }

  /**
   * Shared hitscan resolution for the player and bots. World geometry blocks
   * shots; the nearest enemy head/body sphere takes damage.
   */
  resolveShot(shooter, origin, dir, opts) {
    const worldHit = this.world.raycast(origin, dir, opts.range, false);
    let bestT = worldHit ? worldHit.distance : opts.range;
    let hitActor = null;
    let head = false;

    for (const a of this.actors) {
      if (!a.alive || a === shooter || a.team === shooter.team) continue;

      const th = raySphere(origin, dir, a.pos.x, a.pos.y + 1.86, a.pos.z, 0.27);
      if (th !== null && th < bestT) {
        bestT = th;
        hitActor = a;
        head = true;
      }
      const tb = raySphere(origin, dir, a.pos.x, a.pos.y + 1.12, a.pos.z, 0.5);
      if (tb !== null && tb < bestT) {
        bestT = tb;
        hitActor = a;
        head = false;
      }
    }

    _end.copy(origin).addScaledVector(dir, bestT);
    if (!opts.skipFx) {
      this.effects.tracer(shooter.character.getMuzzleWorld(_muzzle), _end, shooter.teamDef.tracer);
    }

    if (hitActor) {
      shooter.shotsHit += 1;
      if (hitActor.isShielded(this.time)) {
        this.effects.shieldSpark(_end, '#ffe08a');
        if (shooter.isPlayer) {
          this.ui.hitMarker(false);
          this.audio.tone({ freq: 300, to: 440, type: 'triangle', dur: 0.06, gain: 0.07 });
        }
        return null;
      }
      const dmg = head ? opts.damageHead : opts.damageBody;
      this.damageActor(hitActor, dmg, shooter, head, _end);
      return hitActor;
    }

    if (worldHit) {
      this.effects.impact(worldHit.point, shooter.isPlayer ? '#ffd08a' : '#d7b6ff', worldHit.normal);
    }
    return null;
  }

  damageActor(target, dmg, attacker, headshot, point) {
    if (!target.alive) return;
    if (target.isShielded(this.time)) return;

    target.health = Math.max(0, target.health - dmg);
    target.lastDamageTime = this.time;
    if (!target.isPlayer) target.character.setHp(target.health / target.maxHealth);

    if (target.health <= 0) {
      this.killActor(target, attacker, headshot);
    }

    if (attacker.isPlayer) {
      this.ui.hitMarker(target.health <= 0);
      this.audio.hit(target.health <= 0);
    }
    if (target.isPlayer) {
      this.player.camShake = Math.min(1, this.player.camShake + 0.52);
      this.ui.damageFlash();
      this.audio.hurt();
    }
  }

  killActor(victim, killer, headshot) {
    const now = this.time;
    victim.alive = false;
    victim.health = 0;
    victim.deaths += 1;
    victim.respawnTimer = victim.isPlayer ? CONFIG.PLAYER.respawnTime : CONFIG.BOT.respawnTime;
    victim.character.setVisible(false);
    victim.vel.x = 0;
    victim.vel.z = 0;

    killer.kills += 1;
    this.scores[killer.team] += 1;

    if (killer.isPlayer) {
      this.player.addReserve(CONFIG.PLAYER.killReserveBonus);
    }
    if (victim.isPlayer) {
      this.input.clear();
    }

    this.effects.deathBurst(victim.pos, [
      killer.teamDef.color,
      victim.teamDef.color,
      '#ffe2a0',
      '#f4dcc2',
    ]);

    this.ui.pushKill(killer, victim);

    if (this.suddenDeath) {
      this.endMatch();
      return;
    }
    if (this.scores[killer.team] >= CONFIG.SCORE_LIMIT) {
      this.endMatch();
    }
  }

  onResupply() {
    this.audio.reloadDone();
    this.ui.pushNotice('FIELD RESUPPLY · +24 AMMO');
  }

  updateAimHint() {
    const p = this.player;
    if (!p.alive) {
      this.ui.setEnemyAim(false);
      return;
    }
    this.camera.getWorldDirection(_aimDir);
    const worldHit = this.world.raycast(this.camera.position, _aimDir, 70, false);
    let limit = worldHit ? worldHit.distance : 70;
    let enemy = false;
    for (const a of this.actors) {
      if (!a.alive || a.team === p.team) continue;
      const th = raySphere(this.camera.position, _aimDir, a.pos.x, a.pos.y + 1.86, a.pos.z, 0.32);
      if (th !== null && th < limit) {
        enemy = true;
        break;
      }
      const tb = raySphere(this.camera.position, _aimDir, a.pos.x, a.pos.y + 1.12, a.pos.z, 0.55);
      if (tb !== null && tb < limit) {
        enemy = true;
        break;
      }
    }
    this.ui.setEnemyAim(enemy);
  }

  /* ------------------------------------------------------------------ */
  /* Match end                                                          */
  /* ------------------------------------------------------------------ */

  endMatch() {
    if (this.state !== 'playing') return;
    this.state = 'ended';
    this.releaseWakeLock();
    this.input.setEnabled(false);
    this.exitPointerLock();
    this.ui.showTouch(false);
    this.ui.crosshairHidden(true);

    const [a, b] = this.scores;
    const winnerTeam = a > b ? 0 : b > a ? 1 : -1;
    const victory = winnerTeam === this.player.team;
    const accuracy = this.player.shotsFired > 0 ? this.player.shotsHit / this.player.shotsFired : 0;

    this.resultTime = 0;
    this.resultAngle = 0.35;
    this.ui.showResult({
      victory,
      scores: [a, b],
      winnerTeam,
      kills: this.player.kills,
      accuracy,
      duration: this.matchElapsed,
    });
    if (victory) this.audio.victory();
    else this.audio.defeat();
  }

  handleClock(dt) {
    if (this.suddenDeath) {
      this.timeLeft = 0;
      return;
    }
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      if (this.scores[0] === this.scores[1] && CONFIG.SUDDEN_DEATH) {
        this.suddenDeath = true;
        this.ui.pushNotice('SUDDEN DEATH · NEXT ELIMINATION WINS');
        this.audio.tone({ freq: 220, to: 440, type: 'sawtooth', dur: 0.35, gain: 0.12 });
        this.audio.tone({ freq: 330, to: 660, type: 'sawtooth', dur: 0.35, gain: 0.1, delay: 0.16 });
      } else {
        this.endMatch();
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Cameras                                                            */
  /* ------------------------------------------------------------------ */

  updateMenuCamera(dt) {
    this.menuTime += dt;
    const t = this.menuTime;
    const a = -0.24 + Math.sin(t * 0.065) * 0.4;
    const r = 42.5;
    const cam = this.camera;
    cam.position.set(Math.sin(a) * r, 11.6 + Math.sin(t * 0.17) * 0.7, Math.cos(a) * r + 2.0);
    _lookAt.set(0, 5.6, -17);
    cam.lookAt(_lookAt);
    // Keep lookAt-derived rotation but use YXZ order for later gameplay resets.
    cam.rotation.order = 'YXZ';
    if (Math.abs(cam.fov - 52) > 0.01) {
      cam.fov = 52;
      cam.updateProjectionMatrix();
    }
  }

  updateResultCamera(dt) {
    this.resultTime += dt;
    this.resultAngle += dt * 0.085;
    const a = this.resultAngle;
    const r = 35;
    const cam = this.camera;
    cam.position.set(Math.sin(a) * r, 10.5 + Math.sin(this.resultTime * 0.4) * 0.5, Math.cos(a) * r);
    _lookAt.set(0, 4.6, -8);
    cam.lookAt(_lookAt);
    cam.rotation.order = 'YXZ';
  }

  updateCamera(dt, snap = false) {
    const p = this.player;
    const C = CONFIG.CAMERA;
    const cam = this.camera;

    const yaw = p.yaw;
    const pitch = clamp(p.pitch + p.extraPitchKick, C.minPitch - 0.04, C.maxPitch + 0.06);
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);

    // Shoulder pivot point.
    const tx = p.pos.x + cy * C.shoulder;
    const ty = p.pos.y + C.targetHeight;
    const tz = p.pos.z - sy * C.shoulder;

    // Ideal camera position behind the shoulder, plus a little lift.
    _camTarget.set(tx, ty, tz);
    _camDesired.set(
      tx + sy * cp * C.distance,
      ty + C.lift - sp * C.distance,
      tz + cy * cp * C.distance
    );

    const minY = p.pos.y + 0.38;
    if (_camDesired.y < minY) _camDesired.y = minY;

    _camDir.copy(_camDesired).sub(_camTarget);
    const maxLen = _camDir.length() || 1;
    _camDir.divideScalar(maxLen);

    const hit = this.world.raycast(_camTarget, _camDir, maxLen, true);
    let allowed = hit ? Math.max(0.9, hit.distance - 0.3) : maxLen;

    if (snap) p.camDist = allowed;
    else p.camDist = damp(p.camDist, allowed, allowed < p.camDist ? 26 : 6.5, dt);

    let cx = tx + _camDir.x * p.camDist;
    let cyy = ty + _camDir.y * p.camDist;
    let cz = tz + _camDir.z * p.camDist;
    if (cyy < minY) cyy = minY;

    // Damage shake.
    if (p.camShake > 0.005) {
      const s = p.camShake;
      cx += (Math.random() - 0.5) * 0.22 * s;
      cyy += (Math.random() - 0.5) * 0.18 * s;
      cz += (Math.random() - 0.5) * 0.22 * s;
    }

    cam.position.set(cx, cyy, cz);
    cam.rotation.order = 'YXZ';
    cam.rotation.set(pitch, yaw, 0);

    const targetFov = p.sprinting ? C.sprintFov : C.fov;
    const newFov = snap ? targetFov : damp(cam.fov, targetFov, 6, dt);
    if (Math.abs(newFov - cam.fov) > 0.01) {
      cam.fov = newFov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                */
  /* ------------------------------------------------------------------ */

  updateHud() {
    const p = this.player;
    const P = CONFIG.PLAYER;
    const reloadProgress = p.reloading
      ? clamp((this.time - p.reloadStart) / Math.max(0.01, p.reloadEnd - p.reloadStart), 0, 1)
      : 0;
    let status = 'RUSH TO 20';
    if (this.suddenDeath) status = 'SUDDEN DEATH';
    else if (this.timeLeft <= 15) status = 'FINAL SECONDS';

    this.ui.updateHud({
      health: p.health,
      maxHealth: P.maxHealth,
      ammo: p.ammo,
      reserve: p.reserve,
      magazine: P.magazine,
      reloading: p.reloading,
      reloadProgress,
      empty: !p.reloading && p.ammo === 0,
      resupply: !p.reloading && p.ammo === 0 && p.reserve === 0,
      shielding: p.alive && p.isShielded(this.time),
      scores: this.scores,
      timeText: formatClock(this.timeLeft),
      statusText: status,
      urgent: !this.suddenDeath && this.timeLeft <= 15,
      sudden: this.suddenDeath,
      respawning: !p.alive,
      respawnSeconds: Math.max(0, p.respawnTimer),
    });
  }

  /* ------------------------------------------------------------------ */
  /* Main update                                                        */
  /* ------------------------------------------------------------------ */

  update(dt) {
    this.ambientTime += dt;

    if (this.state === 'menu') {
      this.updateMenuCamera(dt);
      for (const a of this.actors) {
        a.character.update(dt, { speed: 0, grounded: true, reload: 0 });
      }
    } else if (this.state === 'playing') {
      this.time += dt;
      this.matchElapsed += dt;

      this.handleClock(dt);
      if (this.state !== 'playing') {
        // Match ended on the clock; still update ambience/effects below.
      } else {
        if (this.player.alive) {
          this.player.update(dt, this.input);
        } else {
          this.player.character.setVisible(false);
          this.updateCamera(dt);
        }
        if (this.state === 'playing') {
          for (const b of this.bots) {
            if (b.alive) b.update(dt);
          }
        }
        if (this.state === 'playing') {
          this.updateRespawns(dt);
          if (this.player.alive) {
            const snap = this.snapCamera;
            this.snapCamera = false;
            this.updateCamera(dt, snap);
          }
          this.updateAimHint();
          this.updateHud();
        }
      }
    } else if (this.state === 'ended') {
      this.updateResultCamera(dt);
      for (const a of this.actors) {
        if (a.alive) a.character.update(dt, { speed: 0, grounded: true, reload: 0 });
      }
    }

    if (this.state !== 'paused') {
      this.effects.update(dt);
      this.world.update(dt, this.ambientTime);
    }
  }
}
