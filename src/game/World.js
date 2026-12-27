/**
 * World: builds the Jaipur rooftop arena, its landmarks, sky, water, props,
 * dynamic ambience, collision data, bullet raycasts and the bot nav grid.
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp, lerp, seededRandom, roundedRect } from './utils.js';
import * as TEX from './textures.js';
import { NavGrid } from './NavGrid.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MAT_CACHE = new Map();

function keyOf(opts) {
  return Object.keys(opts)
    .sort()
    .map((k) => `${k}:${opts[k]}`)
    .join('|');
}

/** Cached standard material helper. */
function mat(color, opts = {}) {
  const key = `${color}|${keyOf(opts)}`;
  let m = MAT_CACHE.get(key);
  if (!m) {
    const { side, ...rest } = opts;
    m = new THREE.MeshStandardMaterial({ color, side, ...rest });
    MAT_CACHE.set(key, m);
  }
  return m;
}

function basic(color, opts = {}) {
  const key = `basic|${color}|${keyOf(opts)}`;
  let m = MAT_CACHE.get(key);
  if (!m) m = new THREE.MeshBasicMaterial({ color, ...opts });
  return m;
}

function addBox(parent, w, h, d, material, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.receive !== false;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, rTop, rBot, h, material, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, opts.segments || 12), material);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.receive !== false;
  parent.add(mesh);
  return mesh;
}

export class World {
  constructor(scene, renderer, quality) {
    this.scene = scene;
    this.renderer = renderer;
    this.quality = quality;
    this.castShadows = quality.shadows !== false;
    this.characterShadows = quality.dynamicShadows === true;
    this.colliders = [];
    this.time = 0;
    this.rng = seededRandom(20261226);
    this.boats = [];
    this.kites = [];
    this.petals = null;
    this.tmp = new THREE.Vector3();

    // Direction of the key light (south-west, fairly low) and the visual
    // afterglow in the sky (north-west, behind Hawa Mahal from the menu).
    this.lightDir = new THREE.Vector3(-0.55, 0.55, 0.62).normalize();
    this.visualSunDir = new THREE.Vector3(-0.42, 0.29, -0.9).normalize();

    TEX.setAnisotropy(Math.min(this.quality.anisotropy ?? 8, renderer.capabilities.getMaxAnisotropy()));

    this.colors = {
      pink: mat('#d07c72', { roughness: 0.92 }),
      pinkDeep: mat('#b96266', { roughness: 0.92 }),
      pinkLight: mat('#e7a38f', { roughness: 0.9 }),
      roseDark: mat('#8f4558', { roughness: 0.92 }),
      sandstone: mat('#d99a78', { roughness: 0.93 }),
      cream: mat('#f2dcc2', { roughness: 0.86 }),
      marble: mat('#f8ecdf', { roughness: 0.58 }),
      marbleShade: mat('#e4d3c4', { roughness: 0.7 }),
      teal: mat('#0f766e', { roughness: 0.62 }),
      tealBright: mat('#1fb3a6', { roughness: 0.55 }),
      deepViolet: mat('#3b1a72', { roughness: 0.78 }),
      violet: mat('#6d28d9', { roughness: 0.7 }),
      gold: mat('#ffc04d', { roughness: 0.28, metalness: 0.78, emissive: '#5a2a00', emissiveIntensity: 0.35 }),
      brass: mat('#b98a35', { roughness: 0.32, metalness: 0.82 }),
      iron: mat('#2b2738', { roughness: 0.55, metalness: 0.45 }),
      wood: mat('#8f5c33', { roughness: 0.86 }),
      woodDark: mat('#5b3620', { roughness: 0.88 }),
      leaf: mat('#2f7a4a', { roughness: 0.92, flatShading: true }),
      leafLight: mat('#4a9c5d', { roughness: 0.92, flatShading: true }),
      leafDark: mat('#1f5a3e', { roughness: 0.92, flatShading: true }),
      soil: mat('#4a2b26', { roughness: 1 }),
      terracotta: mat('#bb6443', { roughness: 0.82 }),
      terracottaDark: mat('#92432d', { roughness: 0.85 }),
      magenta: mat('#e0447c', { roughness: 0.8 }),
      marigold: mat('#ff9a2e', { roughness: 0.8 }),
      lamp: mat('#ffd489', { roughness: 0.4, emissive: '#ffb347', emissiveIntensity: 2.8 }),
      lantern: mat('#ffc56d', { roughness: 0.35, emissive: '#ff9d2e', emissiveIntensity: 2.4 }),
    };

  }

  /**
   * Build the world in stages. Yielding between stages lets the loading screen
   * paint real progress on slow Android devices instead of freezing.
   */
  async build(onProgress = async () => {}) {
    const stage = async (percent, message, fn) => {
      await onProgress(percent, message);
      fn();
    };

    await stage(10, 'Painting sandstone, jaali and marigold textures…', () => {
      this.createTextures();
      this.createSkyAndLights();
      this.createWaterAndLand();
      this.buildArenaFloor();
    });
    await stage(20, 'Raising the central chhatri pavilion…', () => this.buildCenterPavilion());
    await stage(30, 'Setting up bazaar stalls, jaali screens and crates…', () => {
      this.buildStalls();
      this.buildJaaliWalls();
      this.buildCratesAll();
      this.buildUrnsAll();
    });
    await stage(40, 'Planting gardens and carving the parapet…', () => {
      this.buildPlanters();
      this.buildParapetAndPosts();
    });
    await stage(50, 'Building the Hawa Mahal…', () => this.buildHawaMahal());
    await stage(60, 'Raising the Pink City skyline…', () => {
      this.buildCity();
      this.buildSouthGate();
    });
    await stage(68, 'Baking rooftops, boats and kites…', () => {
      this.bakeStatic();
      this.buildBoats();
      this.buildKites();
      this.buildPetals();
    });
    await stage(74, 'Mapping routes for the rival crews…', () => {
      this.nav = new NavGrid(this.colliders, CONFIG.ARENA.gridHalf, 1, 0.5);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Textures and materials                                             */
  /* ------------------------------------------------------------------ */

  createTextures() {
    this.tex = {
      ground: TEX.createGroundTexture(),
      rangoli: TEX.createRangoliTexture(),
      jaali: TEX.createJaaliTexture(),
      wood: TEX.createWoodTexture(),
      stripeTeal: TEX.createStripeTexture('#f8e6c8', '#d9585a', 8),
      stripeViolet: TEX.createStripeTexture('#f1dcff', '#6d28d9', 8),
      signChai: TEX.createSignTexture('CHAI', '#0f766e'),
      signKachori: TEX.createSignTexture('KACHORI', '#4c1d95'),
      signMisri: TEX.createSignTexture('MISRI', '#a33a3a'),
      haveli: {
        rose: TEX.createHaveliTile('rose'),
        ochre: TEX.createHaveliTile('ochre'),
        cream: TEX.createHaveliTile('cream'),
        terracotta: TEX.createHaveliTile('terracotta'),
      },
      petal: TEX.createPetalTexture(),
    };
    this.tex.ground.repeat.set(8, 8);
    this.tex.stripeTeal.repeat.set(5, 1);
    this.tex.stripeViolet.repeat.set(5, 1);

    this.woodMat = mat('#ffffff', { map: this.tex.wood, roughness: 0.86 });
  }

  /* ------------------------------------------------------------------ */
  /* Sky, sun and lights                                                */
  /* ------------------------------------------------------------------ */

  createSkyAndLights() {
    const skyTex = TEX.createSkyTexture();
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(280, 48, 24),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    sky.userData.noBake = true;
    this.scene.add(sky);

    // Bright afterglow disc and halo in the north-west sky.
    const sunPos = this.visualSunDir.clone().multiplyScalar(252);
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(6.4, 36),
      new THREE.MeshBasicMaterial({ color: '#ffe2ad', fog: false, toneMapped: false, depthWrite: false })
    );
    sunDisc.position.copy(sunPos);
    sunDisc.lookAt(0, 8, 0);
    this.scene.add(sunDisc);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: TEX.createGlowTexture(),
        color: '#ffb878',
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      })
    );
    halo.position.copy(sunPos).multiplyScalar(0.985);
    halo.scale.set(44, 44, 1);
    this.scene.add(halo);

    this.scene.fog = new THREE.FogExp2(0xd9796d, 0.0031);
    this.scene.background = new THREE.Color('#251646');

    const hemi = new THREE.HemisphereLight(0xffd6c2, 0x35224f, 1.12);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffb377, 2.65);
    sun.position.copy(this.lightDir).multiplyScalar(82).add(new THREE.Vector3(0, 0, -3));
    sun.target.position.set(0, 0, -3);
    this.scene.add(sun.target);
    if (this.quality.shadows !== false) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(this.quality.shadowMap || 1024, this.quality.shadowMap || 1024);
      sun.shadow.camera.left = -42;
      sun.shadow.camera.right = 42;
      sun.shadow.camera.top = 46;
      sun.shadow.camera.bottom = -40;
      sun.shadow.camera.near = 12;
      sun.shadow.camera.far = 175;
      sun.shadow.bias = -0.00045;
      sun.shadow.normalBias = 0.035;
    }
    this.scene.add(sun);
    this.sun = sun;

    const fill = new THREE.DirectionalLight(0x7f9dff, 0.42);
    fill.position.set(36, 28, -32);
    this.scene.add(fill);

    // Warm practical light under the central chhatri.
    this.pavilionLight = new THREE.PointLight(0xffac5c, 26, 17, 2);
    this.pavilionLight.position.set(0, 4.9, 0);
    // Low and Balanced presets skip the extra point light to save fragment work.
    this.pavilionLight.visible = this.quality.extraLight !== false;
    this.scene.add(this.pavilionLight);
  }

  /* ------------------------------------------------------------------ */
  /* Water and surrounding land                                         */
  /* ------------------------------------------------------------------ */

  createWaterAndLand() {
    const waterGeo = new THREE.PlaneGeometry(900, 900, 1, 1);
    const waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color('#0b3448') },
        uShallow: { value: new THREE.Color('#1d7f83') },
        uGlow: { value: new THREE.Color('#ffb073') },
        uHaze: { value: new THREE.Color('#d9796d') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uDeep;
        uniform vec3 uShallow;
        uniform vec3 uGlow;
        uniform vec3 uHaze;
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          float t = uTime;
          float w1 = sin(p.x * 0.22 + t * 0.8);
          float w2 = sin(p.y * 0.31 - t * 0.62 + sin(p.x * 0.1) * 1.2);
          float w3 = sin((p.x + p.y) * 0.14 + t * 0.5);
          float w = w1 * 0.45 + w2 * 0.35 + w3 * 0.2;
          vec3 col = mix(uDeep, uShallow, smoothstep(-0.7, 0.9, w) * 0.62 + 0.14);
          float bands = sin(p.x * 0.75 + sin(p.y * 0.42 + t * 0.35) * 2.2 + t * 0.9)
                      * sin(p.y * 1.25 - p.x * 0.18 - t * 0.7);
          float spark = smoothstep(0.55, 0.96, bands * 0.5 + 0.5);
          float d = length(p);
          float nearGlow = 1.0 - smoothstep(18.0, 115.0, d);
          col += uGlow * spark * (0.1 + 0.55 * nearGlow);
          col += vec3(0.05, 0.09, 0.1) * w * 0.5;
          float haze = 1.0 - exp(-d * 0.0115);
          col = mix(col, uHaze, haze * 0.8);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      fog: false,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = -5.3;
    water.receiveShadow = false;
    water.userData.noBake = true;
    this.scene.add(water);
    this.waterMat = waterMat;

    const landMat = mat('#5b3b50', { roughness: 1 });
    // North and south banks.
    addBox(this.scene, 280, 0.8, 112, landMat, 0, -5.3, -102.2, { cast: false, receive: false });
    addBox(this.scene, 280, 0.8, 112, landMat, 0, -5.3, 102.2, { cast: false, receive: false });
    // East and west banks.
    addBox(this.scene, 112, 0.8, 94, landMat, 102, -5.3, 0, { cast: false, receive: false });
    addBox(this.scene, 112, 0.8, 94, landMat, -102, -5.3, 0, { cast: false, receive: false });

    // Ghat steps along the water's edge.
    const ghatMat = mat('#8e5d5d', { roughness: 0.95 });
    for (const sign of [-1, 1]) {
      addBox(this.scene, 120, 0.28, 1.4, ghatMat, 0, -4.74, sign * 46.5, { cast: false, receive: false });
      addBox(this.scene, 120, 0.28, 1.4, ghatMat, 0, -5.0, sign * 45.7, { cast: false, receive: false });
    }
    for (const sign of [-1, 1]) {
      addBox(this.scene, 1.4, 0.28, 92, ghatMat, sign * 46.5, -4.74, 0, { cast: false, receive: false });
      addBox(this.scene, 1.4, 0.28, 92, ghatMat, sign * 45.7, -5.0, 0, { cast: false, receive: false });
    }

    // Distant hill silhouettes behind the city.
    const hillMatA = new THREE.MeshBasicMaterial({ color: '#4a2f61', fog: true });
    const hillMatB = new THREE.MeshBasicMaterial({ color: '#3d2a58', fog: true });
    const hillGeo = new THREE.DodecahedronGeometry(40, 0);
    const hills = [
      [-125, -12, -175, 2.7, 0.95, 1.2, hillMatA],
      [-25, -16, -195, 3.4, 1.15, 1.3, hillMatB],
      [95, -14, -180, 2.9, 1.0, 1.2, hillMatA],
      [175, -10, -110, 2.4, 0.9, 1.3, hillMatB],
      [-178, -10, -100, 2.6, 0.95, 1.3, hillMatB],
    ];
    for (const [x, y, z, sx, sy, sz, m] of hills) {
      const hill = new THREE.Mesh(hillGeo, m);
      hill.position.set(x, y, z);
      hill.scale.set(sx, sy, sz);
      hill.rotation.y = x * 0.013;
      this.scene.add(hill);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Arena floor and plinth                                             */
  /* ------------------------------------------------------------------ */

  buildArenaFloor() {
    const plinthMat = mat('#b56463', { roughness: 0.95 });
    const plinth = addBox(this.scene, 71, 5.0, 71, plinthMat, 0, -3.0, 0, { cast: false, receive: false });
    plinth.receiveShadow = true;
    addBox(this.scene, 71.9, 0.36, 71.9, this.colors.pinkLight, 0, -0.62, 0, { cast: false, receive: false });
    addBox(this.scene, 71.9, 0.3, 71.9, this.colors.roseDark, 0, -3.4, 0, { cast: false, receive: false });

    const groundMat = mat('#ffffff', { map: this.tex.ground, roughness: 0.9 });
    const sideMat = mat('#c27269', { roughness: 0.95 });
    const ground = new THREE.Mesh(new THREE.BoxGeometry(67.6, 0.4, 67.6), [
      sideMat,
      sideMat,
      groundMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    ground.position.set(0, -0.2, 0);
    ground.receiveShadow = true;
    ground.castShadow = false;
    ground.userData.noBake = true;
    this.scene.add(ground);

    const rangoli = new THREE.Mesh(
      new THREE.PlaneGeometry(21.4, 21.4),
      new THREE.MeshStandardMaterial({
        map: this.tex.rangoli,
        transparent: true,
        roughness: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    rangoli.rotation.x = -Math.PI / 2;
    rangoli.position.y = 0.015;
    rangoli.receiveShadow = true;
    this.scene.add(rangoli);
  }

  /* ------------------------------------------------------------------ */
  /* Collision helpers                                                  */
  /* ------------------------------------------------------------------ */

  addCollider(cx, cz, sx, sz, opts = {}) {
    const baseY = opts.baseY ?? 0;
    const height = opts.height ?? 2;
    const c = {
      name: opts.name || 'prop',
      minX: cx - sx / 2,
      maxX: cx + sx / 2,
      minZ: cz - sz / 2,
      maxZ: cz + sz / 2,
      minY: baseY,
      maxY: baseY + height,
      player: opts.player !== false,
      bot: opts.bot !== false,
      bullet: opts.bullet !== false,
      camera: opts.camera !== false,
    };
    this.colliders.push(c);
    return c;
  }

  /** Player body test (respects jumping over low props). */
  collidesAt(x, y, z, r, h) {
    for (const c of this.colliders) {
      if (!c.player) continue;
      if (x + r <= c.minX || x - r >= c.maxX || z + r <= c.minZ || z - r >= c.maxZ) continue;
      if (y + 0.06 >= c.maxY) continue;
      if (y + h <= c.minY + 0.04) continue;
      return true;
    }
    return false;
  }

  collidesForBot(x, z, r) {
    for (const c of this.colliders) {
      if (!c.bot || c.maxY < 0.6) continue;
      if (x + r <= c.minX || x - r >= c.maxX || z + r <= c.minZ || z - r >= c.maxZ) continue;
      return true;
    }
    return false;
  }

  /** Move a player with axis-separated sliding. Mutates pos. */
  movePlayer(pos, dx, dz, r, h) {
    const half = CONFIG.ARENA.half;
    const nx = pos.x + dx;
    if (!this.collidesAt(nx, pos.y, pos.z, r, h)) pos.x = nx;
    const nz = pos.z + dz;
    if (!this.collidesAt(pos.x, pos.y, nz, r, h)) pos.z = nz;
    pos.x = clamp(pos.x, -half, half);
    pos.z = clamp(pos.z, -half, half);
  }

  /** Move a grounded bot with axis-separated sliding. Mutates pos. */
  moveBot(pos, dx, dz, r) {
    const half = CONFIG.ARENA.half - 0.2;
    const nx = pos.x + dx;
    if (!this.collidesForBot(nx, pos.z, r)) pos.x = nx;
    const nz = pos.z + dz;
    if (!this.collidesForBot(pos.x, nz, r)) pos.z = nz;
    pos.x = clamp(pos.x, -half, half);
    pos.z = clamp(pos.z, -half, half);
  }

  /** Highest walkable surface under the player's feet, up to `ceiling`. */
  supportHeight(x, z, r, ceiling) {
    let top = CONFIG.ARENA.groundY;
    for (const c of this.colliders) {
      if (!c.player) continue;
      if (c.maxY > ceiling + 0.001 || c.maxY <= top) continue;
      if (c.maxY <= c.minY) continue;
      if (x + r <= c.minX || x - r >= c.maxX || z + r <= c.minZ || z - r >= c.maxZ) continue;
      top = c.maxY;
    }
    return top;
  }

  /**
   * Slab ray test against all bullet blockers (and ground) or, for the
   * camera, against camera blockers. Returns the nearest hit or null.
   */
  raycast(origin, dir, maxDist, forCamera = false) {
    let bestT = maxDist;
    let bestC = null;
    let nx = 0;
    let ny = 0;
    let nz = 0;

    if (!forCamera && dir.y < -1e-6) {
      const t = (CONFIG.ARENA.groundY - origin.y) / dir.y;
      if (t > 0.05 && t < bestT) {
        bestT = t;
        bestC = { name: 'ground', cameraOnly: true };
        nx = 0;
        ny = 1;
        nz = 0;
      }
    }

    for (const c of this.colliders) {
      if (forCamera ? !c.camera : !c.bullet) continue;

      let tmin = 0.0001;
      let tmax = bestT;
      let axis = -1;
      let sign = 0;
      let miss = false;

      for (let a = 0; a < 3; a++) {
        const o = a === 0 ? origin.x : a === 1 ? origin.y : origin.z;
        const d = a === 0 ? dir.x : a === 1 ? dir.y : dir.z;
        const mn = a === 0 ? c.minX : a === 1 ? c.minY : c.minZ;
        const mx = a === 0 ? c.maxX : a === 1 ? c.maxY : c.maxZ;

        if (Math.abs(d) < 1e-7) {
          if (o < mn || o > mx) {
            miss = true;
            break;
          }
          continue;
        }
        let t1 = (mn - o) / d;
        let t2 = (mx - o) / d;
        const s = d > 0 ? -1 : 1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tmin) {
          tmin = t1;
          axis = a;
          sign = s;
        }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) {
          miss = true;
          break;
        }
      }

      if (miss || axis < 0) continue;
      if (tmin < bestT) {
        bestT = tmin;
        bestC = c;
        nx = axis === 0 ? sign : 0;
        ny = axis === 1 ? sign : 0;
        nz = axis === 2 ? sign : 0;
      }
    }

    if (!bestC) return null;
    return {
      distance: bestT,
      collider: bestC,
      normal: new THREE.Vector3(nx, ny, nz),
      point: new THREE.Vector3().copy(origin).addScaledVector(dir, bestT),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Builders: garlands, chhatris, pots                                 */
  /* ------------------------------------------------------------------ */

  makeChhatri(parent, x, y, z, opts = {}) {
    const radius = opts.radius ?? 0.8;
    const pillarH = opts.pillarH ?? 1.7;
    const baseH = opts.baseH ?? 0.22;
    const baseMat = opts.baseMat || this.colors.marble;
    const pillarMat = opts.pillarMat || this.colors.marble;
    const domeMat = opts.domeMat || this.colors.marble;
    const g = new THREE.Group();
    g.position.set(x, y, z);

    if (baseH > 0) addBox(g, radius * 2.2, baseH, radius * 2.2, baseMat, 0, baseH / 2, 0, { cast: false });
    const pw = Math.max(0.1, radius * 0.24);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(g, pw, pillarH, pw, pillarMat, sx * radius * 0.62, baseH + pillarH / 2, sz * radius * 0.62, {
          cast: false,
        });
      }
    }
    addBox(g, radius * 2.35, 0.15, radius * 2.35, baseMat, 0, baseH + pillarH + 0.075, 0, { cast: false });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      domeMat
    );
    dome.position.y = baseH + pillarH + 0.15;
    dome.scale.y = 0.95;
    dome.castShadow = false;
    g.add(dome);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.14, radius * 0.62, 8), this.colors.gold);
    finial.position.y = baseH + pillarH + 0.15 + radius * 1.0 + radius * 0.28;
    finial.castShadow = false;
    g.add(finial);
    parent.add(g);
    return g;
  }

  makeGarland(parent, start, end, sag, count = 18, radius = 0.09) {
    const sx = start[0];
    const sy = start[1];
    const sz = start[2];
    const ex = end[0];
    const ey = end[1];
    const ez = end[2];
    const pts = [
      new THREE.Vector3(sx, sy, sz),
      new THREE.Vector3(lerp(sx, ex, 0.25), lerp(sy, ey, 0.25) - sag * 0.55, lerp(sz, ez, 0.25)),
      new THREE.Vector3((sx + ex) / 2, (sy + ey) / 2 - sag, (sz + ez) / 2),
      new THREE.Vector3(lerp(sx, ex, 0.75), lerp(sy, ey, 0.75) - sag * 0.55, lerp(sz, ez, 0.75)),
      new THREE.Vector3(ex, ey, ez),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.024, 5, false), mat('#3a2a1e', { roughness: 0.9 }));
    rope.castShadow = false;
    parent.add(rope);

    const count2 = count;
    const flowers = new THREE.InstancedMesh(
      new THREE.SphereGeometry(radius, 6, 5),
      mat('#ffffff', { roughness: 0.82 }),
      count2
    );
    const cols = ['#ff9a2e', '#ffb23e', '#ffd166', '#ff7a1f', '#ffc95c'];
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < count2; i++) {
      const t = (i + 0.5) / count2;
      curve.getPoint(t, dummy.position);
      dummy.position.y -= radius * 0.2;
      const s = 0.82 + 0.3 * Math.abs(Math.sin(i * 2.37));
      dummy.scale.setScalar(s);
      dummy.rotation.set(i * 0.7, i * 1.1, 0);
      dummy.updateMatrix();
      flowers.setMatrixAt(i, dummy.matrix);
      flowers.setColorAt(i, col.set(cols[i % cols.length]));
    }
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    flowers.castShadow = false;
    flowers.receiveShadow = false;
    parent.add(flowers);
    return curve;
  }

  makePot(scale = 1, bodyMat = this.colors.terracotta, bandMat = this.colors.brass) {
    const g = new THREE.Group();
    const pts = [
      new THREE.Vector2(0.2, 0.0),
      new THREE.Vector2(0.36, 0.05),
      new THREE.Vector2(0.43, 0.3),
      new THREE.Vector2(0.4, 0.58),
      new THREE.Vector2(0.26, 0.8),
      new THREE.Vector2(0.2, 0.88),
      new THREE.Vector2(0.28, 0.95),
      new THREE.Vector2(0.25, 1.0),
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), bodyMat);
    body.castShadow = true;
    g.add(body);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.405, 0.03, 5, 16), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.34;
    g.add(band);
    const neck = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.028, 5, 14), bandMat);
    neck.rotation.x = Math.PI / 2;
    neck.position.y = 0.92;
    g.add(neck);
    g.scale.setScalar(scale);
    return g;
  }

  makeBougainvillea(x, y, z, scale = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    const pot = this.makePot(0.52, this.colors.terracotta, this.colors.brass);
    g.add(pot);
    const blobGeo = new THREE.IcosahedronGeometry(0.34, 0);
    for (let i = 0; i < 4; i++) {
      const leaf = new THREE.Mesh(blobGeo, i % 2 ? this.colors.leaf : this.colors.leafDark);
      leaf.position.set(Math.cos(i * 1.7) * 0.2, 0.62 + (i % 2) * 0.18, Math.sin(i * 1.7) * 0.2);
      leaf.scale.setScalar(0.9 + (i % 3) * 0.15);
      leaf.castShadow = false;
      g.add(leaf);
    }
    const flowerGeo = new THREE.IcosahedronGeometry(0.085, 0);
    for (let i = 0; i < 9; i++) {
      const f = new THREE.Mesh(flowerGeo, i % 3 === 0 ? this.colors.marigold : this.colors.magenta);
      const a = i * 2.4;
      f.position.set(Math.cos(a) * 0.32, 0.62 + (i % 4) * 0.11, Math.sin(a) * 0.3);
      f.castShadow = false;
      g.add(f);
    }
    g.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
    });
    this.scene.add(g);
    return g;
  }

  /* ------------------------------------------------------------------ */
  /* Central chhatri pavilion                                           */
  /* ------------------------------------------------------------------ */

  buildCenterPavilion() {
    const c = this.colors;
    addBox(this.scene, 6.2, 0.85, 6.2, c.pink, 0, 0.425, 0);
    addBox(this.scene, 6.6, 0.3, 6.6, c.cream, 0, 1.0, 0);
    addBox(this.scene, 5.85, 0.03, 5.85, c.teal, 0, 1.165, 0, { cast: false });
    addBox(this.scene, 4.6, 0.025, 4.6, c.cream, 0, 1.185, 0, { cast: false });
    addBox(this.scene, 3.9, 0.025, 3.9, c.pinkDeep, 0, 1.205, 0, { cast: false });
    this.addCollider(0, 0, 6.6, 6.6, { height: 1.15, name: 'central base' });

    const pillarPositions = [
      [-2.6, -2.6],
      [2.6, -2.6],
      [-2.6, 2.6],
      [2.6, 2.6],
    ];
    for (const [px, pz] of pillarPositions) {
      addBox(this.scene, 0.58, 0.36, 0.58, c.marble, px, 1.33, pz);
      addCylinder(this.scene, 0.2, 0.24, 4.45, c.marble, px, 3.73, pz, { segments: 10 });
      addBox(this.scene, 0.56, 0.3, 0.56, c.marble, px, 5.96, pz);
      addBox(this.scene, 0.7, 0.16, 0.7, c.pinkLight, px, 6.02, pz);
      this.addCollider(px, pz, 0.62, 0.62, { baseY: 1.15, height: 4.95, name: 'pillar' });
    }

    // Lintel beams.
    addBox(this.scene, 5.8, 0.34, 0.42, c.pinkLight, 0, 6.02, -2.6);
    addBox(this.scene, 5.8, 0.34, 0.42, c.pinkLight, 0, 6.02, 2.6);
    addBox(this.scene, 0.42, 0.34, 5.8, c.pinkLight, -2.6, 6.02, 0);
    addBox(this.scene, 0.42, 0.34, 5.8, c.pinkLight, 2.6, 6.02, 0);

    // Roof slabs.
    addBox(this.scene, 7.5, 0.34, 7.5, c.pink, 0, 6.27, 0);
    addBox(this.scene, 7.8, 0.14, 7.8, c.cream, 0, 6.44, 0);
    addBox(this.scene, 6.9, 0.22, 6.9, c.pinkDeep, 0, 6.56, 0);
    addCylinder(this.scene, 2.85, 3.0, 0.5, c.marble, 0, 6.86, 0, { segments: 24 });

    // Main dome.
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3.25, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      c.marble
    );
    dome.position.y = 7.08;
    dome.scale.y = 1.06;
    dome.castShadow = true;
    this.scene.add(dome);
    // Dome ribs.
    for (let i = 0; i < 8; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(3.26, 0.045, 5, 20, Math.PI), c.marbleShade);
      rib.rotation.y = (i / 8) * Math.PI;
      rib.position.y = 7.08;
      rib.scale.y = 1.06;
      rib.castShadow = false;
      this.scene.add(rib);
    }
    addCylinder(this.scene, 0.12, 0.24, 1.3, c.gold, 0, 10.5, 0, { segments: 8 });
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), c.gold);
    finial.position.y = 11.3;
    finial.castShadow = false;
    this.scene.add(finial);
    const finialTop = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 8), c.gold);
    finialTop.position.y = 12.05;
    finialTop.castShadow = false;
    this.scene.add(finialTop);

    // Corner chhatris on the roof.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.makeChhatri(this.scene, sx * 3.25, 6.51, sz * 3.25, {
          radius: 0.52,
          pillarH: 0.78,
          baseH: 0.1,
          pillarMat: c.marble,
          domeMat: c.marble,
        });
      }
    }

    // Hanging lanterns under the dome.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCylinder(this.scene, 0.02, 0.02, 0.55, c.iron, sx * 1.65, 5.82, sz * 1.65, {
          segments: 4,
          cast: false,
        });
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), c.lantern);
        lantern.position.set(sx * 1.65, 5.45, sz * 1.65);
        lantern.scale.y = 1.25;
        lantern.castShadow = false;
        this.scene.add(lantern);
        addCylinder(this.scene, 0.13, 0.16, 0.08, c.gold, sx * 1.65, 5.74, sz * 1.65, {
          segments: 8,
          cast: false,
        });
      }
    }

    // Marigold garlands hanging on all four sides.
    const g = 2.6;
    const gy = 5.62;
    this.makeGarland(this.scene, [-g, gy, g], [g, gy, g], 0.62, 22, 0.095);
    this.makeGarland(this.scene, [-g, gy, -g], [g, gy, -g], 0.62, 22, 0.095);
    this.makeGarland(this.scene, [g, gy, -g], [g, gy, g], 0.62, 22, 0.095);
    this.makeGarland(this.scene, [-g, gy, -g], [-g, gy, g], 0.62, 22, 0.095);
  }

  /* ------------------------------------------------------------------ */
  /* Bazaar stalls                                                      */
  /* ------------------------------------------------------------------ */

  buildStall(cx, cz, rotY, signTex, stripeTex, signColorMat) {
    const c = this.colors;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    this.scene.add(g);

    // Counter.
    addBox(g, 4.25, 1.04, 2.0, this.woodMat, 0, 0.52, 0);
    addBox(g, 4.55, 0.12, 2.28, c.cream, 0, 1.1, 0);
    addBox(g, 3.85, 0.74, 0.07, signColorMat, 0, 0.56, 1.02);
    addBox(g, 3.9, 0.07, 0.09, c.gold, 0, 0.93, 1.04, { cast: false });
    addBox(g, 3.9, 0.07, 0.09, c.gold, 0, 0.2, 1.04, { cast: false });
    // Little painted diamonds on the front panel.
    const diamondGeo = new THREE.BoxGeometry(0.26, 0.26, 0.035);
    for (let i = -2; i <= 2; i++) {
      const d = new THREE.Mesh(diamondGeo, c.cream);
      d.position.set(i * 0.72, 0.56, 1.07);
      d.rotation.z = Math.PI / 4;
      d.castShadow = false;
      g.add(d);
    }

    // Poles and striped canopy.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCylinder(g, 0.055, 0.065, 1.5, c.woodDark, sx * 2.02, 1.88, sz * 0.98, { segments: 8 });
      }
    }
    const canopyMat = mat('#ffffff', { map: stripeTex, roughness: 0.85, side: THREE.DoubleSide });
    addBox(g, 4.95, 0.1, 3.0, canopyMat, 0, 2.66, 0.02, { rx: 0.055 });
    addBox(g, 4.95, 0.3, 0.06, canopyMat, 0, 2.46, 1.5, { cast: false });
    addBox(g, 4.95, 0.06, 0.08, c.gold, 0, 2.62, 1.5, { cast: false });

    // Sign facing the lane.
    const signMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.86), signMat);
    sign.position.set(0, 2.06, 1.06);
    g.add(sign);

    // Pots and treats on the counter.
    const p1 = this.makePot(0.4, c.terracotta, c.brass);
    p1.position.set(-1.35, 1.16, 0.22);
    g.add(p1);
    const p2 = this.makePot(0.33, c.brass, c.gold);
    p2.position.set(-0.82, 1.16, -0.15);
    g.add(p2);
    const p3 = this.makePot(0.36, c.terracottaDark, c.brass);
    p3.position.set(1.3, 1.16, 0.18);
    g.add(p3);
    // Stack of small clay cups.
    for (let i = 0; i < 3; i++) {
      addCylinder(g, 0.11, 0.085, 0.15, c.terracotta, 0.82, 1.235 + i * 0.12, 0.28, {
        segments: 8,
        cast: false,
      });
    }
    // Hanging lanterns at the front corners.
    for (const sx of [-1, 1]) {
      addCylinder(g, 0.015, 0.015, 0.3, c.iron, sx * 2.02, 2.5, 1.1, { segments: 4, cast: false });
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.17, 9, 7), c.lantern);
      lantern.position.set(sx * 2.02, 2.27, 1.1);
      lantern.castShadow = false;
      g.add(lantern);
    }

    // Marigold swag under the sign.
    this.makeGarland(g, [-2.0, 2.32, 1.14], [2.0, 2.32, 1.14], 0.34, 19, 0.078);

    this.addCollider(cx, cz, 4.65, 2.75, { height: 2.62, name: 'stall' });
  }

  buildStalls() {
    this.buildStall(-10, 9.5, 0, this.tex.signChai, this.tex.stripeTeal, this.colors.teal);
    this.buildStall(10, -9.5, Math.PI, this.tex.signKachori, this.tex.stripeViolet, this.colors.deepViolet);
  }

  /* ------------------------------------------------------------------ */
  /* Jaali screen walls                                                 */
  /* ------------------------------------------------------------------ */

  buildJaaliWall(cx, cz, len, alongZ, height = 1.9) {
    const c = this.colors;
    const screenH = height - 0.6;
    const screenY = 0.42 + screenH / 2 + 0.01;

    const tex = this.tex.jaali.clone();
    tex.repeat.set(len / 1.12, screenH / 1.12);
    tex.needsUpdate = true;
    const screenMat = new THREE.MeshStandardMaterial({
      map: tex,
      side: THREE.DoubleSide,
      alphaTest: 0.42,
      roughness: 0.86,
    });

    const baseW = alongZ ? 0.95 : len + 0.85;
    const baseD = alongZ ? len + 0.85 : 0.95;
    addBox(this.scene, baseW, 0.42, baseD, c.pink, cx, 0.21, cz);
    addBox(this.scene, alongZ ? 0.98 : len + 0.98, 0.16, alongZ ? len + 0.98 : 0.98, c.cream, cx, height - 0.08, cz);
    addBox(this.scene, alongZ ? 0.7 : len, 0.06, alongZ ? len : 0.7, c.roseDark, cx, 0.45, cz, { cast: false });

    const plane = new THREE.Mesh(new THREE.PlaneGeometry(len, screenH), screenMat);
    plane.position.set(cx, screenY, cz);
    if (alongZ) plane.rotation.y = Math.PI / 2;
    plane.castShadow = true;
    this.scene.add(plane);

    // End posts with small caps.
    const posts = alongZ
      ? [
          [cx, cz - len / 2 - 0.42],
          [cx, cz + len / 2 + 0.42],
        ]
      : [
          [cx - len / 2 - 0.42, cz],
          [cx + len / 2 + 0.42, cz],
        ];
    for (const [px, pz] of posts) {
      addBox(this.scene, 0.98, 2.2, 0.98, c.pink, px, 1.1, pz);
      addBox(this.scene, 1.14, 0.16, 1.14, c.cream, px, 2.24, pz);
      addBox(this.scene, 0.62, 0.34, 0.62, c.marble, px, 2.49, pz);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), c.marble);
      cap.position.set(px, 2.66, pz);
      cap.castShadow = false;
      this.scene.add(cap);
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.32, 8), c.gold);
      fin.position.set(px, 3.08, pz);
      fin.castShadow = false;
      this.scene.add(fin);
    }

    this.addCollider(cx, cz, alongZ ? 1.0 : len + 0.95, alongZ ? len + 0.95 : 1.0, {
      height: 1.95,
      name: 'jaali wall',
    });
  }

  buildJaaliWalls() {
    this.buildJaaliWall(-17.5, 4, 7.2, true);
    this.buildJaaliWall(17.5, -4, 7.2, true);
    this.buildJaaliWall(-5, 17.5, 7.2, false);
    this.buildJaaliWall(5, -17.5, 7.2, false);
  }

  /* ------------------------------------------------------------------ */
  /* Crates                                                             */
  /* ------------------------------------------------------------------ */

  buildCrates(cx, cz) {
    const c = this.colors;
    addBox(this.scene, 1.2, 1.15, 1.2, this.woodMat, cx - 0.52, 0.575, cz + 0.22, { ry: 0.05 });
    addBox(this.scene, 1.0, 1.0, 1.0, this.woodMat, cx + 0.58, 0.5, cz - 0.18, { ry: -0.07 });
    // A folded teal cloth on top.
    addBox(this.scene, 0.62, 0.06, 0.5, c.teal, cx - 0.5, 1.18, cz + 0.2, { ry: 0.2, cast: false });
    // A small pot tucked at the side.
    const pot = this.makePot(0.5, c.terracotta, c.brass);
    pot.position.set(cx + 0.8, 0, cz + 0.5);
    this.scene.add(pot);
    this.addCollider(cx, cz, 2.6, 2.15, { height: 1.15, name: 'crates' });
  }

  buildCratesAll() {
    this.buildCrates(-21, -9);
    this.buildCrates(21, 9);
  }

  /* ------------------------------------------------------------------ */
  /* Ornamental urns                                                    */
  /* ------------------------------------------------------------------ */

  buildUrns(cx, cz) {
    const c = this.colors;
    addBox(this.scene, 1.75, 0.35, 1.75, c.cream, cx, 0.175, cz);
    addBox(this.scene, 1.9, 0.12, 1.9, c.pinkLight, cx, 0.06, cz);
    const big = this.makePot(1.38, c.terracotta, c.brass);
    big.position.set(cx - 0.28, 0.35, cz - 0.1);
    this.scene.add(big);
    const small = this.makePot(0.82, c.brass, c.gold);
    small.position.set(cx + 0.42, 0.35, cz + 0.32);
    this.scene.add(small);
    addCylinder(this.scene, 0.19, 0.24, 0.14, c.brass, cx - 0.28, 1.79, cz - 0.1, { segments: 10, cast: false });
    this.addCollider(cx, cz, 1.85, 1.85, { height: 1.76, name: 'urns' });
  }

  buildUrnsAll() {
    this.buildUrns(-6.5, 3);
    this.buildUrns(6.5, -3);
  }

  /* ------------------------------------------------------------------ */
  /* Rooftop planters                                                   */
  /* ------------------------------------------------------------------ */

  buildPlanter(cx, cz) {
    const c = this.colors;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    this.scene.add(g);

    addBox(g, 3.6, 0.85, 1.3, c.pink, 0, 0.425, 0);
    addBox(g, 3.8, 0.14, 1.5, c.cream, 0, 0.86, 0);
    addBox(g, 3.2, 0.08, 0.92, c.soil, 0, 0.94, 0, { cast: false });
    // Carved diamonds along the front and back.
    const dGeo = new THREE.BoxGeometry(0.22, 0.22, 0.04);
    for (let i = -4; i <= 4; i++) {
      for (const sz of [-1, 1]) {
        const m = new THREE.Mesh(dGeo, c.cream);
        m.position.set(i * 0.4, 0.42, sz * 0.66);
        m.rotation.z = Math.PI / 4;
        m.castShadow = false;
        g.add(m);
      }
    }

    const blob = new THREE.IcosahedronGeometry(0.46, 0);
    const leaves = [
      [-1.3, 1.25, 0.1, 0.9],
      [-0.72, 1.32, -0.12, 1.05],
      [0.05, 1.2, 0.1, 0.85],
      [0.72, 1.28, -0.08, 1.0],
      [1.32, 1.22, 0.08, 0.86],
    ];
    leaves.forEach(([x, y, z, s], i) => {
      const leaf = new THREE.Mesh(blob, i % 2 ? c.leaf : i % 3 ? c.leafLight : c.leafDark);
      leaf.position.set(x, y, z);
      leaf.scale.set(s * 1.1, s * 0.9, s);
      leaf.rotation.y = i * 1.3;
      leaf.castShadow = true;
      g.add(leaf);
    });

    // Bougainvillea blossoms.
    const flowerGeo = new THREE.IcosahedronGeometry(0.105, 0);
    const rng = seededRandom(Math.round(cx * 31 + cz * 17) + 5);
    for (let i = 0; i < 16; i++) {
      const f = new THREE.Mesh(flowerGeo, i % 4 === 0 ? c.marigold : c.magenta);
      f.position.set(-1.55 + rng() * 3.1, 1.22 + rng() * 0.62, -0.32 + rng() * 0.64);
      f.castShadow = false;
      g.add(f);
    }

    // Small neem tree at one end.
    addCylinder(g, 0.07, 0.11, 1.55, c.woodDark, 1.28, 1.62, 0.05, { segments: 7 });
    const treeBlob = new THREE.IcosahedronGeometry(0.58, 0);
    for (const [tx, ty, tz, ts, tm] of [
      [1.28, 2.7, 0.05, 1.05, c.leafDark],
      [0.92, 2.48, 0.22, 0.8, c.leaf],
      [1.55, 2.42, -0.12, 0.78, c.leafLight],
      [1.25, 2.95, -0.08, 0.72, c.leaf],
    ]) {
      const t = new THREE.Mesh(treeBlob, tm);
      t.position.set(tx, ty, tz);
      t.scale.setScalar(ts);
      t.rotation.y = tx * 2.1;
      t.castShadow = true;
      g.add(t);
    }

    this.addCollider(cx, cz, 3.8, 1.5, { height: 0.93, name: 'planter' });
  }

  buildPlanters() {
    this.buildPlanter(-25, 22);
    this.buildPlanter(25, 22);
    this.buildPlanter(-25, -22);
    this.buildPlanter(25, -22);
  }

  /* ------------------------------------------------------------------ */
  /* Parapet, crenellations, lamp posts and garlands                    */
  /* ------------------------------------------------------------------ */

  buildParapetAndPosts() {
    const c = this.colors;
    const W = CONFIG.ARENA.wallHalf; // 33.4
    const H = 1.05;
    const T = 0.8;
    const length = W * 2;

    for (const s of [-1, 1]) {
      addBox(this.scene, length, H, T, c.pink, 0, H / 2, s * W);
      addBox(this.scene, T, H, length, c.pink, s * W, H / 2, 0);
      addBox(this.scene, length + 0.3, 0.16, T + 0.24, c.cream, 0, H + 0.08, s * W, { cast: false });
      addBox(this.scene, T + 0.24, 0.16, length + 0.3, c.cream, s * W, H + 0.08, 0, { cast: false });

      // Camera blockers so the shoulder camera never clips the wall.
      this.addCollider(0, s * (W - 0.15), length, T + 0.3, {
        height: H + 0.5,
        player: false,
        bot: false,
        bullet: false,
        camera: true,
        name: 'parapet camera',
      });
      this.addCollider(s * (W - 0.15), 0, T + 0.3, length, {
        height: H + 0.5,
        player: false,
        bot: false,
        bullet: false,
        camera: true,
        name: 'parapet camera',
      });
    }

    // Crenellation merlons as one instanced mesh.
    const step = 2.0;
    const perSide = Math.floor(length / step);
    const count = perSide * 4;
    const merlons = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      this.colors.pinkLight,
      count
    );
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < perSide; i++) {
        const p = -W + step * 0.5 + i * step;
        // Along X walls.
        dummy.position.set(p, H + 0.16 + 0.21, s * W);
        dummy.scale.set(0.94, 0.42, 0.94);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        merlons.setMatrixAt(idx++, dummy.matrix);
        // Along Z walls.
        dummy.position.set(s * W, H + 0.16 + 0.21, p);
        dummy.scale.set(0.94, 0.42, 0.94);
        dummy.updateMatrix();
        merlons.setMatrixAt(idx++, dummy.matrix);
      }
    }
    merlons.count = idx;
    merlons.castShadow = this.castShadows;
    merlons.receiveShadow = true;
    this.scene.add(merlons);

    // Corner chhatris on the parapet.
    const cc = W - 0.1;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.makeChhatri(this.scene, sx * cc, H + 0.16, sz * cc, {
          radius: 1.15,
          pillarH: 1.95,
          baseH: 0.3,
          pillarMat: c.marble,
          domeMat: c.marble,
        });
      }
    }

    // Eight lamp posts around the rim, joined by marigold garlands.
    const P = W - 1.05;
    const posts = [
      [-P, -P],
      [0, -P],
      [P, -P],
      [P, 0],
      [P, P],
      [0, P],
      [-P, P],
      [-P, 0],
    ];
    const topY = H + 0.16 + 3.15;
    for (const [px, pz] of posts) {
      addBox(this.scene, 0.62, 0.34, 0.62, c.cream, px, H + 0.33, pz, { cast: false });
      addCylinder(this.scene, 0.11, 0.15, 3.05, c.sandstone, px, H + 0.5 + 1.525, pz, { segments: 8 });
      addBox(this.scene, 0.56, 0.12, 0.56, c.cream, px, H + 3.58, pz, { cast: false });
      addBox(this.scene, 0.38, 0.52, 0.38, c.lantern, px, H + 3.9, pz, { cast: false });
      addBox(this.scene, 0.48, 0.07, 0.48, c.gold, px, H + 4.2, pz, { cast: false });
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.42, 4), c.pinkLight);
      cap.position.set(px, H + 4.46, pz);
      cap.rotation.y = Math.PI / 4;
      cap.castShadow = false;
      this.scene.add(cap);
      // Keep the shoulder camera from clipping through the lamp post.
      this.addCollider(px, pz, 0.72, 0.72, {
        baseY: H + 0.16,
        height: 4.4,
        player: false,
        bot: false,
        bullet: false,
        camera: true,
        name: 'lamp post camera',
      });
    }
    for (let i = 0; i < posts.length; i++) {
      const a = posts[i];
      const b = posts[(i + 1) % posts.length];
      this.makeGarland(
        this.scene,
        [a[0], topY, a[1]],
        [b[0], topY, b[1]],
        0.92,
        20,
        0.105
      );
    }

    // Potted bougainvillea on the rim.
    for (const [x, z] of [
      [-16, W],
      [16, W],
      [-16, -W],
      [16, -W],
      [W, -16],
      [W, 16],
      [-W, -16],
      [-W, 16],
    ]) {
      this.makeBougainvillea(x, H + 0.16, z, 1.0);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Hawa Mahal backdrop                                                */
  /* ------------------------------------------------------------------ */

  buildHawaMahal() {
    const c = this.colors;
    const baseY = -4.9;
    const tiers = [
      { w: 42, d: 9.0, h: 9.1, cols: 13, front: -51.4, variant: 'pink' },
      { w: 35, d: 7.6, h: 5.4, cols: 11, front: -51.7, variant: 'deep' },
      { w: 28, d: 6.2, h: 4.5, cols: 9, front: -52.0, variant: 'pink' },
      { w: 21, d: 5.0, h: 3.8, cols: 7, front: -52.2, variant: 'deep' },
      { w: 14.5, d: 4.0, h: 3.2, cols: 5, front: -52.4, variant: 'pink' },
    ];

    let y = baseY;
    let last = null;
    for (const t of tiers) {
      const zc = t.front - t.d / 2;
      addBox(this.scene, t.w, t.h, t.d, c.pink, 0, y + t.h / 2, zc, { cast: false, receive: false });

      const facadeTex = TEX.createFacadeTexture(t.cols, 3, t.variant);
      const facadeMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.9 });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(t.w - 0.9, t.h - 0.8), facadeMat);
      face.position.set(0, y + t.h / 2 + 0.04, t.front + 0.035);
      this.scene.add(face);

      // Projecting ledge below each tier.
      addBox(this.scene, t.w + 1.2, 0.34, t.d + 0.95, c.pinkLight, 0, y - 0.17, zc + 0.22, {
        cast: false,
        receive: false,
      });
      addBox(this.scene, t.w - 0.3, 0.14, t.d + 0.35, c.pinkDeep, 0, y + t.h + 0.07, zc + 0.1, {
        cast: false,
        receive: false,
      });

      last = { ...t, zc, base: y };
      y += t.h;
    }

    const topY = y;
    const topZ = last.zc;

    // Central marble dome.
    addCylinder(this.scene, 5.2, 5.6, 0.42, c.marbleShade, 0, topY + 0.25, topZ, {
      segments: 24,
      cast: false,
      receive: false,
    });
    addCylinder(this.scene, 4.6, 4.95, 1.25, c.marble, 0, topY + 1.05, topZ, {
      segments: 24,
      cast: false,
      receive: false,
    });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.7, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      c.marble
    );
    dome.position.set(0, topY + 1.66, topZ);
    dome.scale.y = 1.18;
    this.scene.add(dome);
    addCylinder(this.scene, 0.16, 0.34, 2.2, c.gold, 0, topY + 7.4, topZ, {
      segments: 8,
      cast: false,
      receive: false,
    });
    const fin1 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), c.gold);
    fin1.position.set(0, topY + 8.65, topZ);
    this.scene.add(fin1);
    const fin2 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.2, 8), c.gold);
    fin2.position.set(0, topY + 9.7, topZ);
    this.scene.add(fin2);

    // Rooftop chhatris.
    for (const [x, yy, z, r, ph] of [
      [-6.25, topY, -53.1, 0.9, 1.45],
      [6.25, topY, -53.1, 0.9, 1.45],
      [-6.25, topY, -55.6, 0.9, 1.45],
      [6.25, topY, -55.6, 0.9, 1.45],
      [-9.7, topY - 3.2, -52.7, 0.8, 1.2],
      [9.7, topY - 3.2, -52.7, 0.8, 1.2],
    ]) {
      this.makeChhatri(this.scene, x, yy, z, {
        radius: r,
        pillarH: ph,
        baseH: 0.2,
        pillarMat: c.marble,
        domeMat: c.marble,
      });
    }

    // Flag pole on the roof.
    addCylinder(this.scene, 0.06, 0.08, 6.5, c.iron, -12.0, topY - 3.2 + 3.2, -53.4, {
      segments: 6,
      cast: false,
      receive: false,
    });
    const flagGeo = new THREE.BufferGeometry();
    flagGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0, 0, 3.0, -0.45, 0.15, 0, -1.25, 0, 2.4, -1.6, 0.15], 3)
    );
    flagGeo.setIndex([0, 1, 2, 1, 3, 2]);
    flagGeo.computeVertexNormals();
    const flag = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({ color: '#ff9d2e', side: THREE.DoubleSide, roughness: 0.8, emissive: '#5c2500', emissiveIntensity: 0.3 })
    );
    flag.position.set(-11.95, topY + 0.8, -53.4);
    this.scene.add(flag);

    // Bullet-only blocker so shots stop at the palace instead of flying through it.
    this.addCollider(0, -56, 42, 9.5, {
      baseY,
      height: 27,
      player: false,
      bot: false,
      camera: false,
      bullet: true,
      name: 'hawa mahal',
    });
  }

  /* ------------------------------------------------------------------ */
  /* City skyline                                                       */
  /* ------------------------------------------------------------------ */

  addHaveli(x, z, w, d, h, variant, opts = {}) {
    const baseY = -4.9;
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    g.rotation.y = opts.rotation || 0;
    this.scene.add(g);

    const tile = this.tex.haveli[variant].clone();
    tile.repeat.set(Math.max(1, Math.round(w / 4.8)), Math.max(1, Math.round(h / 4.2)));
    tile.needsUpdate = true;
    const sideMat = new THREE.MeshStandardMaterial({ map: tile, roughness: 0.92 });
    const roofMat = mat('#703e4c', { roughness: 0.95 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), sideMat);
    body.position.y = h / 2;
    body.castShadow = false;
    body.receiveShadow = false;
    g.add(body);
    // Roof slab covers the tiled top face (which shares the wall texture).
    addBox(g, w + 0.2, 0.22, d + 0.2, roofMat, 0, h - 0.02, 0, { cast: false, receive: false });

    const trim = this.colors.cream;
    const pt = 0.34;
    const ph = 0.42;
    addBox(g, w + 0.34, ph, pt, trim, 0, h + ph / 2, d / 2 - pt / 2, { cast: false, receive: false });
    addBox(g, w + 0.34, ph, pt, trim, 0, h + ph / 2, -d / 2 + pt / 2, { cast: false, receive: false });
    addBox(g, pt, ph, d + 0.34, trim, w / 2 - pt / 2, h + ph / 2, 0, { cast: false, receive: false });
    addBox(g, pt, ph, d + 0.34, trim, -w / 2 + pt / 2, h + ph / 2, 0, { cast: false, receive: false });

    // Rooftop chhatri(s).
    const rng = seededRandom(Math.round(x * 13 + z * 7) + 31);
    const count = h > 11 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const ox = count === 1 ? 0 : (i === 0 ? -1 : 1) * w * 0.24;
      const oz = (rng() - 0.5) * d * 0.25;
      this.makeChhatri(g, ox, h + ph, oz, {
        radius: 1.0 + rng() * 0.28,
        pillarH: 1.5 + rng() * 0.5,
        baseH: 0.2,
        pillarMat: trim,
        domeMat: i === 0 ? this.colors.marble : this.colors.pinkLight,
      });
    }

    // Rooftop water tank / room.
    if (rng() > 0.45) {
      const tx = (rng() > 0.5 ? 1 : -1) * w * 0.3;
      const tz = (rng() - 0.5) * d * 0.3;
      addBox(g, 1.7, 1.15, 1.7, mat('#7f5560', { roughness: 0.95 }), tx, h + 0.95, tz, {
        cast: false,
        receive: false,
      });
      addBox(g, 1.95, 0.12, 1.95, trim, tx, h + 1.58, tz, { cast: false, receive: false });
    }
  }

  buildCity() {
    const specs = [
      // Around Hawa Mahal.
      [-34, -58, 16, 12, 15, 'rose'],
      [34, -59, 17, 12, 16, 'ochre'],
      [-53, -56, 18, 14, 12, 'terracotta'],
      [53, -56, 18, 14, 13, 'cream'],
      // West bank.
      [-68, -30, 17, 18, 15, 'ochre'],
      [-64, -6, 15, 16, 11, 'rose'],
      [-70, 21, 16, 18, 14, 'cream'],
      [-58, 42, 18, 14, 12, 'terracotta'],
      // East bank.
      [68, -30, 17, 18, 14, 'terracotta'],
      [64, -6, 15, 16, 12, 'cream'],
      [70, 21, 16, 18, 15, 'rose'],
      [58, 42, 18, 14, 11, 'ochre'],
      // South bank, flanking the gate.
      [-40, 56, 20, 14, 13, 'ochre'],
      [40, 56, 20, 14, 12, 'rose'],
      [-19, 68, 16, 12, 15, 'cream'],
      [19, 68, 16, 12, 14, 'terracotta'],
      [-57, 67, 20, 14, 10, 'rose'],
      [57, 67, 20, 14, 12, 'ochre'],
      // A second distant row for depth.
      [-86, -52, 20, 18, 20, 'cream'],
      [86, -52, 20, 18, 19, 'rose'],
      [-90, 44, 22, 18, 17, 'ochre'],
      [90, 44, 22, 18, 18, 'terracotta'],
      [-80, 82, 22, 16, 16, 'cream'],
      [80, 82, 22, 16, 17, 'rose'],
    ];
    for (const [x, z, w, d, h, variant] of specs) {
      this.addHaveli(x, z, w, d, h, variant);
    }
  }

  buildSouthGate() {
    const c = this.colors;
    const g = new THREE.Group();
    g.position.set(0, -4.9, 58);
    this.scene.add(g);

    // Towers.
    for (const sx of [-1, 1]) {
      addBox(g, 5.4, 14.5, 6.2, c.pink, sx * 7.6, 7.25, 0, { cast: false, receive: false });
      addBox(g, 5.9, 0.44, 6.7, c.cream, sx * 7.6, 14.7, 0, { cast: false, receive: false });
      addBox(g, 5.0, 0.6, 5.8, c.pinkDeep, sx * 7.6, 0.3, 0, { cast: false, receive: false });
      // Decorative horizontal bands.
      addBox(g, 5.55, 0.28, 6.35, c.cream, sx * 7.6, 8.6, 0, { cast: false, receive: false });
      addBox(g, 5.55, 0.22, 6.35, c.pinkLight, sx * 7.6, 4.5, 0, { cast: false, receive: false });
      this.makeChhatri(g, sx * 7.6, 14.92, 0, {
        radius: 1.35,
        pillarH: 2.0,
        baseH: 0.26,
        pillarMat: c.cream,
        domeMat: c.marble,
      });
    }

    // Gate beam and dark passage.
    addBox(g, 10.2, 4.6, 4.6, c.pink, 0, 9.5, 0, { cast: false, receive: false });
    addBox(g, 10.8, 0.4, 5.0, c.cream, 0, 11.95, 0, { cast: false, receive: false });
    addBox(g, 10.2, 0.3, 4.8, c.pinkLight, 0, 7.3, 0, { cast: false, receive: false });
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(9.8, 7.2), basic('#27142d', { fog: true }));
    dark.position.set(0, 3.6, -2.32);
    g.add(dark);
    // Crenellations on the beam.
    for (let i = -3; i <= 3; i++) {
      addBox(g, 0.9, 0.55, 0.7, c.pinkLight, i * 1.5, 12.45, 2.1, { cast: false, receive: false });
      addBox(g, 0.9, 0.55, 0.7, c.pinkLight, i * 1.5, 12.45, -2.1, { cast: false, receive: false });
    }
    this.makeChhatri(g, 0, 12.15, 0, {
      radius: 1.7,
      pillarH: 2.3,
      baseH: 0.3,
      pillarMat: c.cream,
      domeMat: c.marble,
    });
  }

  /* ------------------------------------------------------------------ */
  /* Static batching                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Merge all static, non-instanced meshes that share a material into one
   * draw call each. Characters, effects, boats, kites and water are added
   * after this runs (or flagged noBake), so they stay dynamic.
   */
  bakeStatic() {
    this.scene.updateMatrixWorld(true);
    const buckets = new Map();
    this.scene.traverse((obj) => {
      if (!obj.isMesh || obj.isInstancedMesh) return;
      if (Array.isArray(obj.material)) return;
      if (obj.userData && obj.userData.noBake) return;
      if (!obj.geometry || !obj.geometry.attributes || !obj.geometry.attributes.position) return;
      const key = `${obj.material.uuid}|${obj.castShadow ? 'c' : 'n'}|${obj.receiveShadow ? 'r' : 'n'}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material: obj.material, cast: obj.castShadow, receive: obj.receiveShadow, items: [] };
        buckets.set(key, bucket);
      }
      bucket.items.push(obj);
    });

    for (const bucket of buckets.values()) {
      if (bucket.items.length < 2) continue;
      const geos = [];
      let ok = true;
      for (const mesh of bucket.items) {
        try {
          const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          for (const name of Object.keys(g.attributes)) {
            if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
          }
          if (!g.attributes.normal) g.computeVertexNormals();
          if (!g.attributes.uv) {
            const count = g.attributes.position.count;
            g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
          }
          g.morphAttributes = {};
          g.clearGroups();
          g.applyMatrix4(mesh.matrixWorld);
          geos.push(g);
        } catch (err) {
          ok = false;
          break;
        }
      }
      if (!ok) {
        geos.forEach((g) => g.dispose());
        continue;
      }
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;

      const baked = new THREE.Mesh(merged, bucket.material);
      baked.castShadow = bucket.cast;
      baked.receiveShadow = bucket.receive;
      baked.name = `baked-${bucket.material.name || 'static'}`;
      for (const mesh of bucket.items) {
        if (mesh.parent) mesh.parent.remove(mesh);
      }
      this.scene.add(baked);
    }

    // Everything built so far is static. Freeze local matrices so the renderer
    // does not rebuild them every frame on mobile CPUs.
    this.scene.updateMatrixWorld(true);
    this.scene.traverse((obj) => {
      if (obj.isMesh || obj.isInstancedMesh || obj.isSprite || obj.isPoints || obj.isLine) {
        obj.updateMatrix();
        obj.matrixAutoUpdate = false;
      }
    });
  }

  /** Children of moving groups (boats, kites) never move by themselves. */
  freezeGroupChildren(group) {
    for (const child of group.children) {
      child.updateMatrix();
      child.matrixAutoUpdate = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Boats, kites, petals                                               */
  /* ------------------------------------------------------------------ */

  buildBoats() {
    const specs = [
      [-43.5, 15, 0.3, '#ffe1b0'],
      [43.5, -8, -0.45, '#5fd6c5'],
      [27, 43.5, 2.3, '#ffd27d'],
      [-33, -43, 0.9, '#ffb7a8'],
    ];
    for (const [x, z, rot, sailColor] of specs) {
      const g = new THREE.Group();
      g.position.set(x, -5.2, z);
      g.rotation.y = rot;
      // Hull: stretched, slightly tapered box plus upturned ends.
      addBox(g, 1.1, 0.46, 3.2, this.colors.woodDark, 0, 0.1, 0, { cast: false, receive: false });
      addBox(g, 1.24, 0.12, 3.4, this.colors.cream, 0, 0.37, 0, { cast: false, receive: false });
      addCylinder(g, 0.28, 0.36, 0.5, this.colors.pinkDeep, 0, 0.22, 1.72, {
        segments: 8,
        rx: Math.PI / 2,
        cast: false,
        receive: false,
      });
      addCylinder(g, 0.27, 0.33, 0.46, this.colors.pinkDeep, 0, 0.24, -1.72, {
        segments: 8,
        rx: Math.PI / 2,
        cast: false,
        receive: false,
      });
      addCylinder(g, 0.035, 0.045, 3.7, this.colors.woodDark, 0, 2.2, 0.2, {
        segments: 6,
        cast: false,
        receive: false,
      });
      // Lateen-style triangular sail.
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.72, 0.24, 0, 3.95, 0.2, 0, 0.72, 1.9], 3));
      sg.setIndex([0, 1, 2]);
      sg.computeVertexNormals();
      const sail = new THREE.Mesh(
        sg,
        new THREE.MeshStandardMaterial({
          color: sailColor,
          side: THREE.DoubleSide,
          roughness: 0.86,
          emissive: '#3b1c12',
          emissiveIntensity: 0.25,
        })
      );
      g.add(sail);

      const pennantGeo = new THREE.BufferGeometry();
      pennantGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 4.05, 0.2, 0.7, 3.85, 0.2, 0, 3.65, 0.2], 3));
      pennantGeo.setIndex([0, 1, 2]);
      pennantGeo.computeVertexNormals();
      const pennant = new THREE.Mesh(
        pennantGeo,
        new THREE.MeshStandardMaterial({ color: '#ff7b3a', side: THREE.DoubleSide, roughness: 0.8 })
      );
      g.add(pennant);

      this.freezeGroupChildren(g);
      this.scene.add(g);
      this.boats.push({ group: g, baseY: -5.2, phase: x * 0.17 + z * 0.11, baseRot: rot });
    }
  }

  buildKites() {
    const specs = [
      { x: -24, y: 25, z: -36, s: 1.7, color: '#ff5a8a' },
      { x: 24, y: 30, z: -43, s: 1.45, color: '#ffb23e' },
      { x: 5, y: 34, z: -73, s: 2.0, color: '#22c7b7' },
      { x: -50, y: 20, z: -22, s: 1.35, color: '#ffd166' },
      { x: 48, y: 23, z: 6, s: 1.5, color: '#c084fc' },
      { x: -18, y: 26, z: 48, s: 1.4, color: '#ff8a2a' },
    ];
    const kiteGeo = new THREE.BufferGeometry();
    kiteGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0, 0.95, 0, 0.64, 0.05, 0, 0, -0.8, 0, -0.64, 0.05, 0, 0, 0.05, 0],
        3
      )
    );
    kiteGeo.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
    kiteGeo.computeVertexNormals();

    const stickMat = new THREE.LineBasicMaterial({ color: '#3a2030', transparent: true, opacity: 0.6, fog: false });
    for (const s of specs) {
      const g = new THREE.Group();
      const matK = new THREE.MeshBasicMaterial({
        color: s.color,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const kite = new THREE.Mesh(kiteGeo, matK);
      g.add(kite);
      // Cross sticks.
      const sticks = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0.95, 0),
          new THREE.Vector3(0, -0.8, 0),
          new THREE.Vector3(-0.64, 0.05, 0),
          new THREE.Vector3(0.64, 0.05, 0),
        ]),
        stickMat
      );
      sticks.position.z = 0.01;
      g.add(sticks);
      // Tail with little bows.
      const tailPts = [];
      for (let i = 0; i <= 8; i++) {
        tailPts.push(new THREE.Vector3(Math.sin(i * 1.25) * 0.22, -0.8 - i * 0.38, 0));
      }
      const tailLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(tailPts),
        new THREE.LineBasicMaterial({ color: '#ffe9cf', transparent: true, opacity: 0.72, fog: false })
      );
      g.add(tailLine);
            const bowGeos = [];
      for (let i = 2; i <= 7; i += 2) {
        const bg = new THREE.PlaneGeometry(0.3, 0.14);
        bg.rotateZ(i * 0.7);
        bg.translate(tailPts[i].x, tailPts[i].y, 0);
        bowGeos.push(bg);
      }
      const bowMesh = new THREE.Mesh(mergeGeometries(bowGeos, false), matK);
      bowGeos.forEach((bg) => bg.dispose());
      g.add(bowMesh);

      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(s.s);
      this.freezeGroupChildren(g);
      this.scene.add(g);
      this.kites.push({ group: g, baseX: s.x, baseY: s.y, baseZ: s.z, phase: s.x * 0.13 + s.z * 0.07, speed: 0.35 + (s.x % 5) * 0.02 });
    }
  }

  buildPetals() {
    const count = Math.max(20, this.quality.petals ?? 90);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const meta = [];
    const palette = ['#ffb23e', '#ff8a2a', '#ffd166', '#ff9d5c', '#ffe0a8'];
    const col = new THREE.Color();
    const rng = seededRandom(888);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = -31 + rng() * 62;
      positions[i * 3 + 1] = 0.6 + rng() * 9;
      positions[i * 3 + 2] = -31 + rng() * 62;
      col.set(palette[i % palette.length]);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
      meta.push({
        speed: 0.35 + rng() * 0.65,
        phase: rng() * Math.PI * 2,
        bob: 0.12 + rng() * 0.22,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.17,
      map: this.tex.petal,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      sizeAttenuation: true,
      alphaTest: 0.04,
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    this.scene.add(points);
    this.petals = { points, meta, positions, count };
  }

  /* ------------------------------------------------------------------ */
  /* Ambience update                                                    */
  /* ------------------------------------------------------------------ */

  update(dt, elapsed) {
    this.time = elapsed;
    if (this.waterMat) this.waterMat.uniforms.uTime.value = elapsed;

    for (const b of this.boats) {
      b.group.position.y = b.baseY + Math.sin(elapsed * 0.85 + b.phase) * 0.08;
      b.group.rotation.z = Math.sin(elapsed * 0.65 + b.phase) * 0.055;
      b.group.rotation.x = Math.sin(elapsed * 0.5 + b.phase * 1.7) * 0.03;
      b.group.rotation.y = b.baseRot + Math.sin(elapsed * 0.12 + b.phase) * 0.1;
    }

    for (const k of this.kites) {
      const g = k.group;
      g.position.x = k.baseX + Math.sin(elapsed * k.speed + k.phase) * 3.8;
      g.position.y = k.baseY + Math.sin(elapsed * k.speed * 1.7 + k.phase) * 1.3;
      g.position.z = k.baseZ + Math.cos(elapsed * k.speed * 0.6 + k.phase) * 1.5;
      g.rotation.z = 0.22 + Math.sin(elapsed * 1.1 + k.phase) * 0.16;
      g.rotation.y = Math.sin(elapsed * 0.55 + k.phase * 1.3) * 0.42;
      g.rotation.x = 0.1 + Math.sin(elapsed * 0.9 + k.phase) * 0.1;
    }

    if (this.petals) {
      const { positions, meta, count, points } = this.petals;
      for (let i = 0; i < count; i++) {
        const m = meta[i];
        const ix = i * 3;
        positions[ix] += dt * (0.35 + m.speed * 0.55);
        positions[ix + 1] += Math.sin(elapsed * 1.25 + m.phase) * dt * m.bob;
        positions[ix + 2] += dt * (0.22 * Math.sin(elapsed * 0.6 + m.phase) + 0.08);
        if (positions[ix] > 31.5) positions[ix] = -31.5;
        if (positions[ix + 2] > 31.5) positions[ix + 2] = -31.5;
        if (positions[ix + 1] < 0.35) positions[ix + 1] = 9.5;
        if (positions[ix + 1] > 10.5) positions[ix + 1] = 0.7;
      }
      points.geometry.attributes.position.needsUpdate = true;
    }

    if (this.pavilionLight) {
      this.pavilionLight.intensity = 25 + Math.sin(elapsed * 2.6) * 2.2;
    }
  }
}
