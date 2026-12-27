/**
 * Stylised low-poly Jaipur fighter. One rig is used by the player and bots.
 * Model forward is -Z; root rotation.y follows the actor's yaw.
 */
import * as THREE from 'three';
import { clamp, damp, makeCanvas, roundedRect } from './utils.js';
import { createFlashTexture } from './textures.js';

let SHARED = null;
const CHAR_MATS = new Map();

function charMat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = CHAR_MATS.get(key);
  if (!m) {
    const { side, ...rest } = opts;
    m = new THREE.MeshStandardMaterial({ color, side, ...rest });
    CHAR_MATS.set(key, m);
  }
  return m;
}

function getShared() {
  if (SHARED) return SHARED;
  SHARED = {
    torso: new THREE.CapsuleGeometry(0.27, 0.38, 3, 8),
    sash: new THREE.CylinderGeometry(0.3, 0.31, 0.14, 10),
    chest: new THREE.BoxGeometry(0.34, 0.22, 0.075),
    emblem: new THREE.BoxGeometry(0.1, 0.08, 0.03),
    backPatch: new THREE.BoxGeometry(0.25, 0.3, 0.035),
    shoulder: new THREE.SphereGeometry(0.13, 8, 6),
    head: new THREE.SphereGeometry(0.21, 12, 10),
    eye: new THREE.SphereGeometry(0.026, 6, 5),
    beard: new THREE.SphereGeometry(0.14, 8, 6),
    turban: new THREE.SphereGeometry(0.235, 12, 9),
    band: new THREE.TorusGeometry(0.232, 0.036, 6, 16).rotateX(Math.PI / 2),
    knot: new THREE.SphereGeometry(0.085, 8, 6),
    kalgi: new THREE.ConeGeometry(0.06, 0.28, 6),
    arm: new THREE.CapsuleGeometry(0.088, 0.36, 2, 6).translate(0, -0.27, 0),
    glove: new THREE.SphereGeometry(0.087, 7, 6),
    leg: new THREE.CapsuleGeometry(0.108, 0.46, 2, 6).translate(0, -0.35, 0),
    foot: new THREE.BoxGeometry(0.22, 0.15, 0.33),
    gunBody: new THREE.BoxGeometry(0.1, 0.13, 0.5),
    gunStock: new THREE.BoxGeometry(0.09, 0.16, 0.32),
    gunBarrel: new THREE.CylinderGeometry(0.028, 0.032, 0.56, 8).rotateX(Math.PI / 2),
    gunGrip: new THREE.BoxGeometry(0.08, 0.1, 0.18),
    gunMag: new THREE.BoxGeometry(0.07, 0.2, 0.11),
    gunSight: new THREE.BoxGeometry(0.05, 0.05, 0.1),
    ring: new THREE.TorusGeometry(0.62, 0.03, 6, 26).rotateX(Math.PI / 2),
    blobGeo: new THREE.CircleGeometry(0.62, 16),
    blobMat: new THREE.MeshBasicMaterial({
      color: '#080410',
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      toneMapped: false,
    }),
    hpGeo: null,
    flashTexture: createFlashTexture(),
  };
  return SHARED;
}

function put(parent, geometry, material, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  if (opts.sx || opts.sy || opts.sz) mesh.scale.set(opts.sx || 1, opts.sy || 1, opts.sz || 1);
  mesh.castShadow = opts.cast !== false;
  parent.add(mesh);
  return mesh;
}

export class Character {
  constructor({
    look,
    teamColor,
    isPlayer = false,
    name = '',
    hasHpBar = false,
    hpColor = '#ffb23e',
    castShadow = true,
  }) {
    this.look = look;
    this.teamColor = teamColor;
    this.isPlayer = isPlayer;
    this.name = name;
    this.hasHpBar = hasHpBar;
    this.hpColor = hpColor;
    this.time = Math.random() * 10;
    this.phase = Math.random() * Math.PI * 2;
    this.walkAmp = 0;
    this.gunKick = 0;
    this.flashTime = 0;
    this.hpRatio = 1;

    const S = getShared();
    this.root = new THREE.Group();
    this.root.name = `fighter-${name || 'player'}`;

    // Materials.
    const primary = charMat(look.primary, { roughness: 0.78 });
    const secondary = charMat(look.secondary, { roughness: 0.72 });
    const turban = charMat(look.turban, { roughness: 0.8 });
    const accent = charMat(look.accent, { roughness: 0.7, emissive: look.accent, emissiveIntensity: 0.08 });
    const pants = charMat(look.pants, { roughness: 0.9 });
    const skin = charMat(look.skin, { roughness: 0.82 });
    const shoe = charMat('#261a2b', { roughness: 0.85 });
    const dark = charMat('#1b1626', { roughness: 0.6 });
    const gunmetal = charMat('#2b2939', { roughness: 0.45, metalness: 0.45 });
    const gunWood = charMat(look.secondary, { roughness: 0.7 });
    const gold = charMat('#ffc857', { roughness: 0.35, metalness: 0.7, emissive: '#5a2c00', emissiveIntensity: 0.25 });

    // Legs (root-level so they pivot at the hips).
    this.legL = new THREE.Group();
    this.legL.position.set(-0.16, 0.9, 0);
    put(this.legL, S.leg, pants, 0, 0, 0);
    put(this.legL, S.foot, shoe, 0, -0.79, -0.045);
    this.root.add(this.legL);

    this.legR = new THREE.Group();
    this.legR.position.set(0.16, 0.9, 0);
    put(this.legR, S.leg, pants, 0, 0, 0);
    put(this.legR, S.foot, shoe, 0, -0.79, -0.045);
    this.root.add(this.legR);

    // Upper body group: pivot near the hips so we can lean and bob.
    this.upper = new THREE.Group();
    this.upper.position.y = 0.9;
    this.root.add(this.upper);

    put(this.upper, S.torso, primary, 0, 0.34, 0, { cast: true });
    put(this.upper, S.sash, secondary, 0, 0.045, 0, { cast: false });
    put(this.upper, S.chest, secondary, 0, 0.46, -0.245, { cast: false });
    put(this.upper, S.emblem, gold, 0, 0.5, -0.292, { cast: false });
    put(this.upper, S.backPatch, accent, 0, 0.47, 0.265, { cast: false });
    put(this.upper, S.shoulder, secondary, -0.32, 0.65, 0, { cast: false });
    put(this.upper, S.shoulder, secondary, 0.32, 0.65, 0, { cast: false });

    // Head and turban.
    put(this.upper, S.head, skin, 0, 0.94, 0);
    put(this.upper, S.eye, dark, -0.075, 0.975, -0.188, { cast: false });
    put(this.upper, S.eye, dark, 0.075, 0.975, -0.188, { cast: false });
    if (look.beard) put(this.upper, S.beard, charMat(look.beard, { roughness: 0.92 }), 0, 0.86, -0.12, { sx: 0.9, sy: 0.72, sz: 0.55, cast: false });
    put(this.upper, S.turban, turban, 0, 1.075, 0, { sx: 1.16, sy: 0.86, sz: 1.16 });
    put(this.upper, S.band, secondary, 0, 1.025, 0, { cast: false });
    put(this.upper, S.knot, turban, 0.06, 1.22, 0.02, { sx: 1.15, sy: 0.9, sz: 0.9, cast: false });
    put(this.upper, S.kalgi, accent, 0.15, 1.31, 0.02, { rz: -0.5, cast: false });
    // Scarf tail down the back of the turban.
    put(this.upper, new THREE.BoxGeometry(0.085, 0.3, 0.03), secondary, 0, 0.96, 0.255, { rx: 0.24, cast: false });

    // Arms. Right arm (viewer's left when seen from behind) holds the rifle.
    this.armR = new THREE.Group();
    this.armR.position.set(0.36, 0.66, 0);
    this.armR.rotation.set(1.18, 0, -0.3);
    put(this.armR, S.arm, primary, 0, 0, 0);
    put(this.armR, S.glove, secondary, 0, -0.57, 0, { cast: false });
    this.upper.add(this.armR);

    this.armL = new THREE.Group();
    this.armL.position.set(-0.36, 0.66, 0);
    this.armL.rotation.set(1.3, 0, 0.46);
    put(this.armL, S.arm, primary, 0, 0, 0);
    put(this.armL, S.glove, secondary, 0, -0.57, 0, { cast: false });
    this.upper.add(this.armL);

    // Rifle.
    this.gun = new THREE.Group();
    this.gunBase = new THREE.Vector3(0.28, 0.48, -0.36);
    this.gun.position.copy(this.gunBase);
    put(this.gun, S.gunBody, gunmetal, 0, 0.02, -0.18, { cast: false });
    put(this.gun, S.gunStock, gunWood, 0, -0.01, 0.19, { cast: false });
    put(this.gun, S.gunBarrel, gunmetal, 0, 0.055, -0.63, { cast: false });
    put(this.gun, S.gunGrip, gunWood, 0, -0.055, -0.42, { cast: false });
    put(this.gun, S.gunMag, dark, 0, -0.125, -0.055, { rx: 0.2, cast: false });
    put(this.gun, S.gunSight, gold, 0, 0.105, -0.12, { cast: false });
    // Tiny team ribbon on the stock.
    put(this.gun, S.emblem, gold, 0, 0.04, 0.34, { cast: false });
    this.upper.add(this.gun);

    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.055, -0.95);
    this.gun.add(this.muzzle);

    const flashMat = new THREE.SpriteMaterial({
      map: S.flashTexture,
      color: '#ffd48a',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.muzzleFlash = new THREE.Sprite(flashMat);
    this.muzzleFlash.position.set(0, 0.055, -1.02);
    this.muzzleFlash.scale.set(0.85, 0.85, 1);
    this.muzzleFlash.visible = false;
    this.gun.add(this.muzzleFlash);

    // Team ring under the feet.
    const ringMat = new THREE.MeshBasicMaterial({
      color: teamColor,
      transparent: true,
      opacity: isPlayer ? 0.85 : 0.55,
      depthWrite: false,
      toneMapped: false,
    });
    this.ring = new THREE.Mesh(S.ring, ringMat);
    this.ring.position.y = 0.035;
    this.ring.renderOrder = 2;
    this.root.add(this.ring);

    // World-space health + name plate for bots.
    this.hpCanvas = null;
    this.hpTexture = null;
    this.hpSprite = null;
    if (hasHpBar) {
      this.hpCanvas = makeCanvas(256, 72);
      this.hpTexture = new THREE.CanvasTexture(this.hpCanvas);
      this.hpTexture.colorSpace = THREE.SRGBColorSpace;
      this.hpTexture.minFilter = THREE.LinearFilter;
      this.hpTexture.generateMipmaps = false;
      const spriteMat = new THREE.SpriteMaterial({
        map: this.hpTexture,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        fog: false,
        toneMapped: false,
      });
      this.hpSprite = new THREE.Sprite(spriteMat);
      this.hpSprite.scale.set(1.95, 0.55, 1);
      this.hpSprite.position.y = 2.72;
      this.hpSprite.renderOrder = 3;
      this.root.add(this.hpSprite);
      this.drawHpBar();
    }

    // Mobile presets use a baked static shadow map, so fighters do not cast
    // real-time shadows. A cheap blob shadow keeps them grounded instead.
    if (!castShadow) {
      this.root.traverse((obj) => {
        if (obj.isMesh) obj.castShadow = false;
      });
      this.blob = new THREE.Mesh(S.blobGeo, S.blobMat);
      this.blob.rotation.x = -Math.PI / 2;
      this.blob.position.y = 0.02;
      this.blob.renderOrder = 1;
      this.root.add(this.blob);
    }
  }

  drawHpBar() {
    if (!this.hpCanvas) return;
    const ctx = this.hpCanvas.getContext('2d');
    const W = 256;
    const H = 72;
    ctx.clearRect(0, 0, W, H);

    // Name.
    ctx.font = "700 27px 'Trebuchet MS', 'Segoe UI', Arial, sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(12, 6, 26, 0.92)';
    ctx.strokeText(this.name, W / 2, 21);
    ctx.fillStyle = this.teamColor;
    ctx.fillText(this.name, W / 2, 21);

    // Bar background.
    roundedRect(ctx, 26, 39, 204, 21, 10);
    ctx.fillStyle = 'rgba(12, 6, 26, 0.86)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 238, 212, 0.55)';
    ctx.stroke();

    // Fill.
    const ratio = clamp(this.hpRatio, 0, 1);
    if (ratio > 0.01) {
      const w = Math.max(14, 198 * ratio);
      roundedRect(ctx, 29, 42, w, 15, 7.5);
      const g = ctx.createLinearGradient(29, 0, 29 + w, 0);
      const base = ratio < 0.32 ? '#ff5d6c' : this.hpColor;
      g.addColorStop(0, base);
      g.addColorStop(1, ratio < 0.32 ? '#ff9aa5' : '#ffe6b8');
      ctx.fillStyle = g;
      ctx.fill();
    }
    this.hpTexture.needsUpdate = true;
  }

  setHp(ratio) {
    const r = clamp(ratio, 0, 1);
    if (Math.abs(r - this.hpRatio) < 0.004) return;
    this.hpRatio = r;
    this.drawHpBar();
  }

  triggerMuzzleFlash() {
    this.flashTime = 0.055;
    this.gunKick = 0.095;
    this.muzzleFlash.visible = true;
  }

  getMuzzleWorld(out = new THREE.Vector3()) {
    this.muzzle.getWorldPosition(out);
    return out;
  }

  setVisible(visible) {
    this.root.visible = visible;
    if (this.hpSprite) this.hpSprite.visible = visible;
  }

  update(dt, { speed = 0, grounded = true, reload = 0 } = {}) {
    this.time += dt;
    const moving = grounded && speed > 0.2;
    if (moving) this.phase += dt * (5.2 + speed * 1.25);
    const targetAmp = moving ? Math.min(0.92, 0.26 + speed * 0.085) : 0;
    this.walkAmp = damp(this.walkAmp, targetAmp, 12, dt);

    const swing = Math.sin(this.phase) * this.walkAmp;
    if (grounded) {
      this.legL.rotation.x = damp(this.legL.rotation.x, swing, 18, dt);
      this.legR.rotation.x = damp(this.legR.rotation.x, -swing, 18, dt);
    } else {
      this.legL.rotation.x = damp(this.legL.rotation.x, 0.45, 10, dt);
      this.legR.rotation.x = damp(this.legR.rotation.x, -0.32, 10, dt);
    }

    this.upper.position.y =
      0.9 + Math.abs(Math.sin(this.phase)) * 0.032 * this.walkAmp + Math.sin(this.time * 2.1) * 0.007;
    this.upper.rotation.x = -0.03 - this.walkAmp * 0.07;

    const rp = reload > 0 ? Math.sin(clamp(reload, 0, 1) * Math.PI) : 0;
    this.gunKick = damp(this.gunKick, 0, 18, dt);
    this.gun.position.set(this.gunBase.x, this.gunBase.y - rp * 0.09, this.gunBase.z + this.gunKick * 0.28);
    this.gun.rotation.x = -rp * 0.5 + this.gunKick * 0.12;
    this.gun.rotation.z = rp * 0.16;
    this.armL.rotation.x = 1.3 - rp * 0.55;

    if (this.flashTime > 0) {
      this.flashTime -= dt;
      if (this.flashTime <= 0) this.muzzleFlash.visible = false;
      else this.muzzleFlash.material.rotation = Math.random() * Math.PI * 2;
    } else if (this.muzzleFlash.visible) {
      this.muzzleFlash.visible = false;
    }
  }
}
