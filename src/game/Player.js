import { CONFIG } from './config.js';
import { clamp, damp } from './utils.js';
import { Actor } from './Actor.js';

/** Third-person player controller: movement, jumping, sprinting and shooting. */
export class Player extends Actor {
  constructor(game, def, index) {
    super(game, def, index);
    this.pitch = 0;
    this.grounded = true;
    this.moveSpeedNow = 0;
    this.ammo = CONFIG.PLAYER.magazine;
    this.reserve = CONFIG.PLAYER.reserve;
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
    this.nextShotTime = 0;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.resupplyAt = 0;
    this.sprinting = false;
    this.camShake = 0;
    this.extraPitchKick = 0;
    this.camDist = CONFIG.CAMERA.distance;
    this.camPos = null;
  }

  reset(spawn, now) {
    this.pos.set(spawn.x, CONFIG.ARENA.groundY, spawn.z);
    this.vel.set(0, 0, 0);
    this.yaw = spawn.yaw;
    this.pitch = 0;
    this.grounded = true;
    this.health = CONFIG.PLAYER.maxHealth;
    this.alive = true;
    this.ammo = CONFIG.PLAYER.magazine;
    this.reserve = CONFIG.PLAYER.reserve;
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
    this.nextShotTime = 0;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.resupplyAt = 0;
    this.sprinting = false;
    this.spawnProtectUntil = now + CONFIG.PLAYER.spawnShield;
    this.camShake = 0;
    this.extraPitchKick = 0;
    this.camDist = CONFIG.CAMERA.distance;
    this.moveSpeedNow = 0;
    this.syncVisual();
  }

  startReload(now) {
    if (this.reloading || !this.alive) return;
    if (this.ammo >= CONFIG.PLAYER.magazine || this.reserve <= 0) return;
    this.reloading = true;
    this.reloadStart = now;
    this.reloadEnd = now + CONFIG.PLAYER.reloadTime;
    this.game.audio.reload();
  }

  finishReload() {
    const P = CONFIG.PLAYER;
    const need = P.magazine - this.ammo;
    const take = Math.min(need, this.reserve);
    this.ammo += take;
    this.reserve -= take;
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
    this.game.audio.reloadDone();
  }

  /** Called after an elimination to keep the fight flowing. */
  addReserve(amount) {
    this.reserve = Math.min(CONFIG.PLAYER.reserve, this.reserve + amount);
  }

  update(dt, input) {
    const now = this.game.time;
    const P = CONFIG.PLAYER;
    const C = CONFIG.CAMERA;
    const world = this.game.world;

    // Look (mouse/touch deltas arrive pre-scaled).
    const look = input.consumeLook();
    this.yaw += look.yaw;
    this.pitch = clamp(this.pitch + look.pitch, C.minPitch, C.maxPitch);
    this.extraPitchKick = damp(this.extraPitchKick, 0, 14, dt);
    this.camShake = damp(this.camShake, 0, 6, dt);

    // Movement relative to the camera.
    const move = input.getMove();
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    let dx = fx * move.y + rx * move.x;
    let dz = fz * move.y + rz * move.x;
    const mag = Math.hypot(dx, dz);
    if (mag > 1) {
      dx /= mag;
      dz /= mag;
    }
    const moveMag = Math.min(1, mag);

    this.sprinting = input.sprinting && move.y > 0.25 && moveMag > 0.35 && this.grounded;
    const speed = this.sprinting ? P.sprintSpeed : P.walkSpeed;
    const accel = this.grounded ? P.accel : P.airAccel;
    this.vel.x = damp(this.vel.x, dx * speed, accel, dt);
    this.vel.z = damp(this.vel.z, dz * speed, accel, dt);

    world.movePlayer(this.pos, this.vel.x * dt, this.vel.z * dt, this.radius, this.height);

    // Jumping, gravity and landing on props.
    if (this.coyote > 0) this.coyote -= dt;
    if (this.jumpBuffer > 0) this.jumpBuffer -= dt;
    if (input.consumeJump()) this.jumpBuffer = 0.15;
    if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0)) {
      this.vel.y = P.jumpSpeed;
      this.grounded = false;
      this.jumpBuffer = 0;
      this.coyote = 0;
      this.game.audio.jump();
      this.game.effects.dust(this.pos);
    }

    this.vel.y -= P.gravity * dt;
    let ny = this.pos.y + this.vel.y * dt;
    if (this.vel.y <= 0) {
      const support = world.supportHeight(this.pos.x, this.pos.z, this.radius * 0.78, this.pos.y + 0.27);
      if (ny <= support) {
        if (!this.grounded && this.vel.y < -9) this.game.effects.dust(this.pos, 4, 0.8);
        ny = support;
        this.vel.y = 0;
        this.grounded = true;
        this.coyote = 0.1;
      } else {
        this.grounded = false;
      }
    } else {
      this.grounded = false;
    }
    if (ny < CONFIG.ARENA.groundY) {
      ny = CONFIG.ARENA.groundY;
      this.vel.y = 0;
      this.grounded = true;
    }
    this.pos.y = ny;

    this.moveSpeedNow = Math.hypot(this.vel.x, this.vel.z);

    // Reloading.
    if (this.reloading && now >= this.reloadEnd) this.finishReload();
    if (input.consumeReload()) {
      if (this.reloading) {
        // Cancel a reload in progress (feels responsive on touch).
        this.reloading = false;
        this.reloadStart = 0;
        this.reloadEnd = 0;
      } else {
        this.startReload(now);
      }
    }

    // Emergency resupply when completely dry.
    if (!this.reloading && this.ammo === 0 && this.reserve === 0) {
      if (this.resupplyAt === 0) this.resupplyAt = now + P.resupplyTime;
      if (now >= this.resupplyAt) {
        this.ammo = P.resupplyAmmo;
        this.reserve = P.resupplyReserve;
        this.resupplyAt = 0;
        this.game.onResupply();
      }
    } else {
      this.resupplyAt = 0;
    }

    // Shooting.
    if (input.firing && !this.reloading && now >= this.nextShotTime) {
      if (this.ammo > 0) {
        this.nextShotTime = now + 1 / P.fireRate;
        this.ammo -= 1;
        this.lastShotTime = now;
        this.game.playerShoot();
        this.character.triggerMuzzleFlash();
        this.extraPitchKick += 0.011;
        if (this.ammo === 0 && this.reserve > 0) {
          this.startReload(now);
        } else if (this.ammo === 0) {
          this.game.audio.empty();
        }
      } else if (!this.reloading && this.reserve > 0) {
        this.startReload(now);
      }
    }

    // Visuals.
    const reloadProgress = this.reloading
      ? clamp((now - this.reloadStart) / (this.reloadEnd - this.reloadStart), 0, 1)
      : 0;
    this.updateCharacter(dt, this.grounded ? this.moveSpeedNow : 0.5, this.grounded, reloadProgress);
  }
}
