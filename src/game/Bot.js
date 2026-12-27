import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp, damp, dampAngle, degToRad, rand } from './utils.js';
import { Actor } from './Actor.js';

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();

/**
 * AI fighter: picks the nearest rival, navigates with a grid distance field,
 * takes line-of-sight shots in bursts and strafes in close combat.
 */
export class Bot extends Actor {
  constructor(game, def, index) {
    super(game, def, index);
    this.accuracy = def.accuracy ?? 0.85;
    this.aggression = def.aggression ?? 0.65;
    this.field = game.world.nav.createField();
    this.fieldTimer = 0;
    this.fieldTargetId = null;
    this.target = null;
    this.retargetTimer = 0;
    this.hasLOS = false;
    this.hadLOS = false;
    this.losTimer = 0;
    this.strafeDir = index % 2 === 0 ? 1 : -1;
    this.strafeTimer = 0.8 + Math.random();
    this.ammo = CONFIG.BOT.magazine;
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
    this.burstLeft = 0;
    this.burstPauseUntil = 0;
    this.reactionUntil = 0;
    this.nextShotTime = 0;
    this.lastPos = new THREE.Vector3();
    this.unstickDir = { x: 0, z: 0 };
    this.unstickUntil = 0;
    this.stuckCheck = 0;
    this.threatTimer = 0;
    this.lastLOSPoint = null;
    this.spawnIndex = 0;
  }

  reset(spawn, now, spawnIndex = 0) {
    this.spawnIndex = spawnIndex;
    this.pos.set(spawn.x, CONFIG.ARENA.groundY, spawn.z);
    this.vel.set(0, 0, 0);
    this.yaw = spawn.yaw;
    this.health = CONFIG.BOT.maxHealth;
    this.alive = true;
    this.respawnTimer = 0;
    this.spawnProtectUntil = now + CONFIG.BOT.spawnShield;
    this.ammo = CONFIG.BOT.magazine;
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
    this.burstLeft = 0;
    this.burstPauseUntil = 0;
    this.reactionUntil = 0;
    this.nextShotTime = 0;
    this.fieldTimer = 0;
    this.fieldTargetId = null;
    this.target = null;
    this.retargetTimer = 0.1 + Math.random() * 0.4;
    this.hasLOS = false;
    this.hadLOS = false;
    this.losTimer = 0;
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = rand(0.8, 2.0);
    this.lastPos.copy(this.pos);
    this.unstickUntil = 0;
    this.stuckCheck = 0.6 + Math.random() * 0.4;
    this.lastLOSPoint = null;
    this.character.setHp(1);
    this.syncVisual();
  }

  startReload(now) {
    if (this.reloading) return;
    const B = CONFIG.BOT;
    this.reloading = true;
    this.reloadStart = now;
    this.reloadEnd = now + B.reloadTime * rand(0.88, 1.12);
    this.burstLeft = 0;
    this.reactionUntil = 0;
  }

  chooseTarget() {
    let best = null;
    let bestScore = Infinity;
    for (const a of this.game.actors) {
      if (!a.alive || a.team === this.team) continue;
      const d = Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z);
      let score = d;
      if (a === this.target) score -= 2.6;
      if (a.isPlayer) score -= 1.0;
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }
    if (best !== this.target) {
      this.target = best;
      this.fieldTimer = 0;
      this.fieldTargetId = null;
      this.burstLeft = 0;
      this.reactionUntil = 0;
      this.burstPauseUntil = this.game.time + rand(0.2, 0.45);
    }
    this.retargetTimer = rand(0.65, 1.15);
  }

  /** Line of sight from this bot's shoulder to the target's centre mass. */
  checkLOS(target) {
    const world = this.game.world;
    const ox = this.pos.x;
    const oy = this.pos.y + this.eyeHeight;
    const oz = this.pos.z;
    const tx = target.pos.x;
    const ty = target.pos.y + 1.15;
    const tz = target.pos.z;
    let dx = tx - ox;
    let dz = tz - oz;
    const flat = Math.hypot(dx, dz);
    if (flat < 0.01) return true;
    dx /= flat;
    dz /= flat;

    // Start slightly in front of the chest so our own cover does not count.
    _origin.set(ox + dx * 0.45, oy, oz + dz * 0.45);
    _dir.set(tx - _origin.x, ty - _origin.y, tz - _origin.z);
    const full = _dir.length();
    _dir.divideScalar(full || 1);

    const hit = world.raycast(_origin, _dir, full, false);
    return !hit || hit.distance > full - 0.35;
  }

  update(dt) {
    const now = this.game.time;
    const B = CONFIG.BOT;
    const world = this.game.world;
    const nav = world.nav;

    // Target selection.
    this.retargetTimer -= dt;
    if (this.retargetTimer <= 0 || !this.target || !this.target.alive) {
      this.chooseTarget();
    }
    const target = this.target;

    // Finish reloading.
    if (this.reloading && now >= this.reloadEnd) {
      this.reloading = false;
      this.ammo = B.magazine;
      this.reloadStart = 0;
      this.reloadEnd = 0;
    }

    // Line-of-sight checks, staggered over time.
    this.losTimer -= dt;
    if (this.losTimer <= 0) {
      this.losTimer = rand(0.11, 0.19);
      this.hasLOS = !!target && this.checkLOS(target);
    }

    if (this.hasLOS && !this.hadLOS) {
      this.reactionUntil = now + rand(B.reactionMin, B.reactionMax);
      this.burstLeft = 0;
    } else if (!this.hasLOS && this.hadLOS) {
      this.burstLeft = 0;
      this.burstPauseUntil = now + 0.25;
      this.reactionUntil = 0;
    }
    this.hadLOS = this.hasLOS;

    let moveX = 0;
    let moveZ = 0;
    let speed = B.moveSpeed;
    let faceYaw = this.yaw;

    if (target) {
      const dx = target.pos.x - this.pos.x;
      const dz = target.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const dirX = dx / dist;
      const dirZ = dz / dist;
      faceYaw = Math.atan2(-dirX, -dirZ);

      if (this.hasLOS) {
        // Close-quarters strafing.
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          this.strafeDir = Math.random() < 0.5 ? -1 : 1;
          this.strafeTimer = rand(1.0, 2.4);
        }
        let toward = 0;
        if (dist > B.preferRangeMax) toward = 1;
        else if (dist < B.preferRangeMin) toward = -1;
        else toward = 0.16 * this.aggression;

        const px = -dirZ * this.strafeDir;
        const pz = dirX * this.strafeDir;
        moveX = dirX * toward + px;
        moveZ = dirZ * toward + pz;

        if (dist < 3.8) {
          moveX -= dirX * 1.0;
          moveZ -= dirZ * 1.0;
        }
        const l = Math.hypot(moveX, moveZ);
        if (l > 1) {
          moveX /= l;
          moveZ /= l;
        }
        speed = B.engageSpeed + this.aggression * 0.5;
        if (!this.reloading && this.ammo <= 0) this.startReload(now);
      } else {
        // Navigate toward the target along the flow field.
        this.fieldTimer -= dt;
        if (this.fieldTimer <= 0 || this.fieldTargetId !== target.id) {
          nav.computeField(target.pos.x, target.pos.z, this.field);
          this.fieldTimer = rand(0.42, 0.68);
          this.fieldTargetId = target.id;
        }
        const d = nav.direction(this.pos.x, this.pos.z, this.field);
        if (d) {
          moveX = d.x;
          moveZ = d.z;
        } else {
          moveX = dirX;
          moveZ = dirZ;
        }
        speed = B.moveSpeed;
        if (!this.reloading && this.ammo <= 2) this.startReload(now);
      }
    } else {
      // No rivals alive: drift toward the middle.
      const d = Math.hypot(this.pos.x, this.pos.z);
      if (d > 4) {
        moveX = -this.pos.x / d;
        moveZ = -this.pos.z / d;
        faceYaw = Math.atan2(-moveX, -moveZ);
        speed = B.moveSpeed * 0.65;
      }
    }

    // Unstick maneuver.
    if (now < this.unstickUntil) {
      moveX = this.unstickDir.x;
      moveZ = this.unstickDir.z;
    }

    // Soft separation from other fighters so bots do not stack.
    for (const other of this.game.actors) {
      if (other === this || !other.alive) continue;
      const ox = this.pos.x - other.pos.x;
      const oz = this.pos.z - other.pos.z;
      const d2 = ox * ox + oz * oz;
      if (d2 > 0.0001 && d2 < 2.05 * 2.05) {
        const d = Math.sqrt(d2);
        const push = ((2.05 - d) / 2.05) * 1.15;
        moveX += (ox / d) * push;
        moveZ += (oz / d) * push;
      }
    }
    const ml = Math.hypot(moveX, moveZ);
    if (ml > 1) {
      moveX /= ml;
      moveZ /= ml;
    }

    // Integrate motion with collision and sliding.
    this.vel.x = damp(this.vel.x, moveX * speed, 9, dt);
    this.vel.z = damp(this.vel.z, moveZ * speed, 9, dt);
    const beforeX = this.pos.x;
    const beforeZ = this.pos.z;
    world.moveBot(this.pos, this.vel.x * dt, this.vel.z * dt, this.radius);

    // If collision stopped us, bleed off velocity.
    if (Math.abs(this.pos.x - beforeX) < Math.abs(this.vel.x * dt) * 0.35) this.vel.x *= 0.4;
    if (Math.abs(this.pos.z - beforeZ) < Math.abs(this.vel.z * dt) * 0.35) this.vel.z *= 0.4;

    this.yaw = dampAngle(this.yaw, faceYaw, B.rotationSpeed, dt);

    // Stuck detection, evaluated every ~0.7s.
    this.stuckCheck -= dt;
    if (this.stuckCheck <= 0) {
      const moved = Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z);
      const trying = ml > 0.25;
      if (trying && moved < 0.3) {
        this.strafeDir *= -1;
        this.strafeTimer = rand(0.9, 1.8);
        let ux = -moveZ;
        let uz = moveX;
        if (Math.random() < 0.5) {
          ux = -ux;
          uz = -uz;
        }
        const ul = Math.hypot(ux, uz) || 1;
        this.unstickDir.x = ux / ul;
        this.unstickDir.z = uz / ul;
        this.unstickUntil = now + 0.45;
        this.fieldTimer = 0;
      }
      this.lastPos.copy(this.pos);
      this.stuckCheck = rand(0.55, 0.8);
    }

    // Shooting logic.
    if (target && this.hasLOS && !this.reloading && this.ammo > 0) {
      const dist = Math.hypot(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
      if (dist < B.range) this.updateShooting(now, target);
    } else {
      // Keep reaction sequencing clean while out of sight.
      if (this.burstLeft > 0 && !this.hasLOS) this.burstLeft = 0;
    }

    // Animation.
    const reloadProgress = this.reloading
      ? clamp((now - this.reloadStart) / (this.reloadEnd - this.reloadStart), 0, 1)
      : 0;
    const animSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.updateCharacter(dt, animSpeed, true, reloadProgress);
  }

  updateShooting(now, target) {
    const B = CONFIG.BOT;
    if (this.burstLeft > 0) {
      if (now >= this.nextShotTime) {
        this.game.botShoot(this, target);
        this.burstLeft -= 1;
        this.ammo -= 1;
        this.nextShotTime = now + 1 / B.fireRate;
        this.character.triggerMuzzleFlash();
        if (this.ammo <= 0) {
          this.startReload(now);
        } else if (this.burstLeft === 0) {
          this.burstPauseUntil =
            now + rand(B.burstPauseMin, B.burstPauseMax) * (1.2 - this.aggression * 0.25);
        }
      }
    } else if (now >= this.burstPauseUntil) {
      if (this.reactionUntil === 0) {
        this.reactionUntil = now + rand(B.reactionMin, B.reactionMax);
      }
      if (now >= this.reactionUntil) {
        this.burstLeft = B.burstSize;
        this.reactionUntil = 0;
        this.nextShotTime = now;
      }
    }
  }

  /** Spread half-angle (radians) for this bot's aim. */
  getAimSpread() {
    return degToRad(1.5 + (1 - this.accuracy) * 12);
  }

  /** Bots never jump; keeps a consistent physics API with the player. */
  get grounded() {
    return true;
  }
}
