import * as THREE from 'three';
import { createGlowTexture } from './textures.js';

/** Short-lived visual effects: tracers, impacts, sparks, dust and death embers. */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    const glow = createGlowTexture();

    // Tracer pool.
    this.tracers = [];
    for (let i = 0; i < 18; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial({
        color: '#ffd27d',
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      line.renderOrder = 5;
      scene.add(line);
      this.tracers.push({ line, mat, life: 0, maxLife: 0.085 });
    }
    this.tracerIndex = 0;

    // Impact flash sprites.
    this.impacts = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glow,
        color: '#ffd08a',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 6;
      scene.add(sprite);
      this.impacts.push({ sprite, mat, life: 0, maxLife: 0.16, size: 0.5 });
    }
    this.impactIndex = 0;

    // One shared Points cloud for embers and dust.
    this.maxParticles = 160;
    this.pPositions = new Float32Array(this.maxParticles * 3);
    this.pColors = new Float32Array(this.maxParticles * 3);
    this.pVel = new Float32Array(this.maxParticles * 3);
    this.pLife = new Float32Array(this.maxParticles);
    this.pMaxLife = new Float32Array(this.maxParticles);
    this.pBaseSize = new Float32Array(this.maxParticles);
    for (let i = 0; i < this.maxParticles; i++) this.pPositions[i * 3 + 1] = -999;
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPositions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.pColors, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.16,
      map: glow,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.points = new THREE.Points(pGeo, pMat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.pIndex = 0;
    this._color = new THREE.Color();
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
  }

  tracer(start, end, color = 0xffc266) {
    const t = this.tracers[this.tracerIndex];
    this.tracerIndex = (this.tracerIndex + 1) % this.tracers.length;
    const pos = t.line.geometry.attributes.position;
    pos.setXYZ(0, start.x, start.y, start.z);
    pos.setXYZ(1, end.x, end.y, end.z);
    pos.needsUpdate = true;
    t.mat.color.setHex(color);
    t.mat.opacity = 0.95;
    t.life = t.maxLife;
    t.line.visible = true;
  }

  impact(point, color = '#ffd08a', normal = null) {
    const h = this.impacts[this.impactIndex];
    this.impactIndex = (this.impactIndex + 1) % this.impacts.length;
    h.sprite.position.copy(point);
    if (normal) h.sprite.position.addScaledVector(normal, 0.05);
    h.mat.color.set(color);
    h.mat.opacity = 1;
    h.life = h.maxLife;
    h.size = 0.42 + Math.random() * 0.22;
    h.sprite.scale.setScalar(h.size);
    h.sprite.visible = true;
    this.spawnParticles(point, color, 5, 2.6, 0.24, 0.16, 0.25, 0.02);
  }

  muzzleSmoke(point) {
    this.spawnParticles(point, '#ffd9a0', 2, 0.7, 0.2, 0.25, 0.16, 0.02);
  }

  dust(pos, count = 6, power = 1) {
    this._a.set(pos.x, pos.y + 0.08, pos.z);
    this.spawnParticles(this._a, '#d9a58a', count, 1.3 * power, 0.4, 0.28, 0.22, -1.2, true);
  }

  deathBurst(pos, colors = ['#ffb23e', '#ff7a1f', '#ffe2a0', '#f4dcc2']) {
    this._a.set(pos.x, pos.y + 1.15, pos.z);
    for (let c = 0; c < colors.length; c++) {
      this.spawnParticles(this._a, colors[c], 9, 4.8, 0.7, 0.35, 0.2, 0.55, false, 1.15);
    }
  }

  shieldSpark(point, color = '#ffe08a') {
    this.impact(point, color);
  }

  spawnParticles(origin, color, count, speed, life, size = 0.2, sizeJitter = 0.05, floor = 0.0, upwardOnly = false, yOffset = 0) {
    this._color.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.pIndex;
      this.pIndex = (this.pIndex + 1) % this.maxParticles;
      const ix = i * 3;
      this.pPositions[ix] = origin.x + (Math.random() - 0.5) * 0.12;
      this.pPositions[ix + 1] = origin.y + (Math.random() - 0.5) * 0.12 + (upwardOnly ? 0 : yOffset * 0.2);
      this.pPositions[ix + 2] = origin.z + (Math.random() - 0.5) * 0.12;

      const theta = Math.random() * Math.PI * 2;
      const phi = upwardOnly ? Math.random() * 0.9 : Math.acos(2 * Math.random() - 1);
      const sp = speed * (0.35 + Math.random() * 0.85);
      const sinPhi = Math.sin(phi);
      this.pVel[ix] = Math.cos(theta) * sinPhi * sp;
      this.pVel[ix + 1] = (upwardOnly ? 0.8 : Math.cos(phi) * 0.85 + 0.3) * sp;
      this.pVel[ix + 2] = Math.sin(theta) * sinPhi * sp;

      this.pLife[i] = life * (0.65 + Math.random() * 0.65);
      this.pMaxLife[i] = this.pLife[i];
      this.pBaseSize[i] = size + (Math.random() - 0.5) * sizeJitter * 2;
      const jitter = 0.82 + Math.random() * 0.3;
      this.pColors[ix] = Math.min(1, this._color.r * jitter);
      this.pColors[ix + 1] = Math.min(1, this._color.g * jitter);
      this.pColors[ix + 2] = Math.min(1, this._color.b * jitter);
    }
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  update(dt) {
    // Tracers fade quickly.
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) {
          t.line.visible = false;
        } else {
          t.mat.opacity = Math.max(0, t.life / t.maxLife) * 0.95;
        }
      }
    }

    // Impact flashes expand and fade.
    for (const h of this.impacts) {
      if (h.life > 0) {
        h.life -= dt;
        if (h.life <= 0) {
          h.sprite.visible = false;
        } else {
          const k = h.life / h.maxLife;
          h.mat.opacity = k;
          h.sprite.scale.setScalar(h.size * (1.7 - 0.7 * k));
        }
      }
    }

    // Ember / dust particles.
    let any = false;
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.pLife[i] <= 0) continue;
      any = true;
      this.pLife[i] -= dt;
      const ix = i * 3;
      if (this.pLife[i] <= 0) {
        this.pPositions[ix + 1] = -999;
        continue;
      }
      this.pVel[ix + 1] -= 7.5 * dt;
      this.pPositions[ix] += this.pVel[ix] * dt;
      this.pPositions[ix + 1] += this.pVel[ix + 1] * dt;
      this.pPositions[ix + 2] += this.pVel[ix + 2] * dt;
      if (this.pPositions[ix + 1] < 0.05) {
        this.pPositions[ix + 1] = 0.05;
        this.pVel[ix + 1] *= -0.35;
        this.pVel[ix] *= 0.65;
        this.pVel[ix + 2] *= 0.65;
      }
    }
    if (any) {
      this.points.geometry.attributes.position.needsUpdate = true;
    }
  }

  clear() {
    for (const t of this.tracers) {
      t.life = 0;
      t.line.visible = false;
    }
    for (const h of this.impacts) {
      h.life = 0;
      h.sprite.visible = false;
    }
    for (let i = 0; i < this.maxParticles; i++) {
      this.pLife[i] = 0;
      this.pPositions[i * 3 + 1] = -999;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
