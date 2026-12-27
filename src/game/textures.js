/**
 * Procedural canvas textures. No external image files are needed, so the
 * game stays light for Android and works offline once loaded.
 */
import * as THREE from 'three';
import { makeCanvas, seededRandom, roundedRect } from './utils.js';

let anisotropy = 4;

export function setAnisotropy(value) {
  anisotropy = Math.max(1, Math.min(8, value || 4));
}

function finishTexture(canvas, { repeat = true, srgb = true } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

function archPath(ctx, x, y, w, h) {
  const cx = x + w / 2;
  const shoulder = y + h * 0.44;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, shoulder);
  ctx.quadraticCurveTo(x, y + h * 0.15, cx, y);
  ctx.quadraticCurveTo(x + w, y + h * 0.15, x + w, shoulder);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

/* ------------------------------------------------------------------ */
/* Sky                                                                */
/* ------------------------------------------------------------------ */

export const SUN_CANVAS_X = 0.82;
export const SUN_CANVAS_Y = 0.405;

export function createSkyTexture() {
  const W = 1024;
  const H = 512;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const rng = seededRandom(4242);

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0.0, '#120a2c');
  sky.addColorStop(0.2, '#28164e');
  sky.addColorStop(0.36, '#522b6b');
  sky.addColorStop(0.445, '#9a4a6e');
  sky.addColorStop(0.485, '#f08868');
  sky.addColorStop(0.51, '#ffc17a');
  sky.addColorStop(0.55, '#b86270');
  sky.addColorStop(0.68, '#543061');
  sky.addColorStop(0.85, '#2a1b49');
  sky.addColorStop(1.0, '#160e2f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Faint evening stars near the zenith.
  for (let i = 0; i < 70; i++) {
    const x = rng() * W;
    const y = rng() * H * 0.28;
    const r = 0.5 + rng() * 1.1;
    ctx.fillStyle = `rgba(255, 238, 220, ${0.15 + rng() * 0.45})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft, layered monsoon clouds.
  const cloud = (cx, cy, rx, ry, color, alpha) => {
    const drawAt = (ox) => {
      ctx.save();
      ctx.translate(cx + ox, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      g.addColorStop(0, `rgba(${color}, ${alpha})`);
      g.addColorStop(0.62, `rgba(${color}, ${alpha * 0.62})`);
      g.addColorStop(1, `rgba(${color}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawAt(0);
    if (cx < rx) drawAt(W);
    if (cx > W - rx) drawAt(-W);
  };

  for (let i = 0; i < 34; i++) {
    const band = rng();
    const cx = rng() * W;
    const cy = H * (0.06 + band * 0.36);
    const rx = 55 + rng() * 125;
    const ry = 11 + rng() * 22;
    let color;
    if (band < 0.45) color = '38, 22, 72';
    else if (band < 0.78) color = '92, 42, 92';
    else color = '212, 92, 94';
    cloud(cx, cy, rx, ry, color, 0.32 + rng() * 0.26);
  }

  // Warm undersides near the horizon.
  for (let i = 0; i < 16; i++) {
    const cx = rng() * W;
    const cy = H * (0.4 + rng() * 0.075);
    const rx = 50 + rng() * 110;
    const ry = 7 + rng() * 13;
    cloud(cx, cy, rx, ry, '255, 168, 112', 0.2 + rng() * 0.2);
  }

  // Sun glow, positioned to sit left of Hawa Mahal from the menu camera.
  const sunX = W * SUN_CANVAS_X;
  const sunY = H * SUN_CANVAS_Y;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 112);
  glow.addColorStop(0, 'rgba(255, 242, 206, 0.92)');
  glow.addColorStop(0.12, 'rgba(255, 216, 146, 0.8)');
  glow.addColorStop(0.36, 'rgba(255, 158, 96, 0.38)');
  glow.addColorStop(0.7, 'rgba(240, 110, 100, 0.12)');
  glow.addColorStop(1, 'rgba(240, 110, 100, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 112, 0, Math.PI * 2);
  ctx.fill();

  const core = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 22);
  core.addColorStop(0, 'rgba(255, 250, 232, 0.95)');
  core.addColorStop(0.5, 'rgba(255, 230, 172, 0.85)');
  core.addColorStop(1, 'rgba(255, 196, 120, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Thin bright cloud bars across the sun.
  cloud(sunX + 20, sunY + 6, 96, 7, '255, 220, 176', 0.42);
  cloud(sunX - 46, sunY - 12, 76, 6, '255, 190, 140', 0.28);

  // Distant birds.
  ctx.strokeStyle = 'rgba(36, 18, 48, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  const birds = [
    [430, 148, 8],
    [452, 160, 6],
    [470, 142, 7],
    [520, 172, 5],
    [390, 170, 5],
  ];
  for (const [bx, by, s] of birds) {
    ctx.beginPath();
    ctx.moveTo(bx - s, by);
    ctx.quadraticCurveTo(bx - s * 0.4, by - s * 0.65, bx, by);
    ctx.quadraticCurveTo(bx + s * 0.4, by - s * 0.65, bx + s, by);
    ctx.stroke();
  }

  return finishTexture(canvas, { repeat: false });
}

/* ------------------------------------------------------------------ */
/* Arena floor                                                        */
/* ------------------------------------------------------------------ */

export function createGroundTexture() {
  const S = 512;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const rng = seededRandom(771);
  const slabs = ['#d48776', '#cc7b6e', '#dc9480', '#c97569', '#d78d7c', '#cf8174'];
  const cell = S / 4;

  ctx.fillStyle = '#95544f';
  ctx.fillRect(0, 0, S, S);

  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const x = i * cell;
      const y = j * cell;
      ctx.fillStyle = slabs[(i * 3 + j * 5 + Math.floor(rng() * 3)) % slabs.length];
      ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);

      const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
      g.addColorStop(0, 'rgba(255, 228, 198, 0.14)');
      g.addColorStop(0.45, 'rgba(255, 228, 198, 0)');
      g.addColorStop(1, 'rgba(70, 24, 36, 0.16)');
      ctx.fillStyle = g;
      ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);

      // Subtle inset border.
      ctx.strokeStyle = 'rgba(255, 225, 190, 0.18)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 8, y + 8, cell - 16, cell - 16);

      // Tiny centre diamond motif.
      const cx = x + cell / 2;
      const cy = y + cell / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = 'rgba(255, 228, 196, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-9, -9, 18, 18);
      ctx.restore();

      // Weathering speckles.
      for (let k = 0; k < 18; k++) {
        ctx.fillStyle = `rgba(${rng() > 0.5 ? '255, 226, 190' : '90, 35, 45'}, ${0.04 + rng() * 0.08})`;
        const r = 1 + rng() * 3;
        ctx.beginPath();
        ctx.arc(x + rng() * cell, y + rng() * cell, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Hairline cracks.
  ctx.strokeStyle = 'rgba(80, 30, 42, 0.22)';
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 9; k++) {
    let x = rng() * S;
    let y = rng() * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 28;
      y += 8 + rng() * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  return finishTexture(canvas, { repeat: true });
}

export function createRangoliTexture() {
  const S = 1024;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;
  const cream = '#ffe7c4';
  const gold = '#ffb23e';
  const teal = '#1fb3a6';
  const rose = '#ff7c78';

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Outer dotted rings.
  ctx.strokeStyle = cream;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(cx, cy, 492, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 472, 0, Math.PI * 2);
  ctx.stroke();

  // 36 marigold beads around the border.
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.fillStyle = i % 3 === 0 ? teal : i % 3 === 1 ? gold : rose;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 448, cy + Math.sin(a) * 448, i % 3 === 0 ? 9 : 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Large lotus petals.
  const petals = 24;
  for (let i = 0; i < petals; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((i / petals) * Math.PI * 2);
    const p = new Path2D();
    p.moveTo(0, -226);
    p.bezierCurveTo(-66, -290, -62, -384, 0, -438);
    p.bezierCurveTo(62, -384, 66, -290, 0, -226);
    const g = ctx.createLinearGradient(0, -230, 0, -438);
    g.addColorStop(0, 'rgba(255, 170, 70, 0.25)');
    g.addColorStop(0.55, 'rgba(255, 196, 102, 0.42)');
    g.addColorStop(1, 'rgba(255, 236, 196, 0.62)');
    ctx.fillStyle = g;
    ctx.fill(p);
    ctx.strokeStyle = cream;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 5;
    ctx.stroke(p);
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -252);
    ctx.quadraticCurveTo(0, -340, 0, -398);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Inner rings.
  const ring = (r, color, width, alpha) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  };
  ring(222, cream, 6, 0.7);
  ring(208, teal, 10, 0.8);
  ring(192, cream, 4, 0.55);
  ring(112, gold, 8, 0.8);

  // Small scallops between the two main rings.
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ctx.strokeStyle = i % 2 ? cream : gold;
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 208, cy + Math.sin(a) * 208, 13, a + Math.PI * 0.5, a + Math.PI * 1.5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  return finishTexture(canvas, { repeat: false });
}

/* ------------------------------------------------------------------ */
/* Hawa Mahal facade                                                  */
/* ------------------------------------------------------------------ */

const FACADE_PALETTES = {
  pink: {
    top: '#e9a391',
    bottom: '#cb706d',
    recess: '#ae5a62',
    pilaster: '#f2b8a3',
    pilasterShade: '#b56065',
    trim: '#ffe1c5',
    dark: '#37162b',
    dark2: '#4b2139',
    lit1: '#ffe0a0',
    lit2: '#f0944b',
    band: '#b45d63',
  },
  deep: {
    top: '#d68a7f',
    bottom: '#b65f63',
    recess: '#964c58',
    pilaster: '#e5a591',
    pilasterShade: '#9f515a',
    trim: '#ffd9bb',
    dark: '#2d1226',
    dark2: '#3f1b33',
    lit1: '#ffd58d',
    lit2: '#e88643',
    band: '#9c4c57',
  },
};

export function createFacadeTexture(cols = 11, rows = 3, variant = 'pink') {
  const W = 1024;
  const H = 512;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const rng = seededRandom(cols * 131 + rows * 17 + (variant === 'deep' ? 99 : 7));
  const pal = FACADE_PALETTES[variant] || FACADE_PALETTES.pink;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, pal.top);
  bg.addColorStop(0.55, pal.bottom);
  bg.addColorStop(1, pal.recess);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Stone grain.
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(${rng() > 0.5 ? '255, 232, 208' : '88, 32, 44'}, ${0.02 + rng() * 0.06})`;
    ctx.fillRect(rng() * W, rng() * H, 2 + rng() * 8, 1 + rng() * 3);
  }

  const topBand = H * 0.065;
  const bottomBand = H * 0.075;
  const cellW = W / cols;
  const cellH = (H - topBand - bottomBand) / rows;

  // Frieze and plinth bands.
  ctx.fillStyle = pal.band;
  ctx.fillRect(0, 0, W, topBand);
  ctx.fillStyle = pal.trim;
  ctx.globalAlpha = 0.7;
  for (let x = 14; x < W; x += 36) {
    ctx.beginPath();
    ctx.arc(x, topBand * 0.52, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = pal.recess;
  ctx.fillRect(0, H - bottomBand, W, bottomBand);
  ctx.fillStyle = pal.trim;
  ctx.globalAlpha = 0.6;
  ctx.fillRect(0, H - bottomBand, W, 4);
  ctx.globalAlpha = 1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * cellW;
      const y0 = topBand + r * cellH;

      // Recessed bay.
      const bayX = x0 + cellW * 0.1;
      const bayY = y0 + cellH * 0.08;
      const bayW = cellW * 0.8;
      const bayH = cellH * 0.8;
      const bayGrad = ctx.createLinearGradient(0, bayY, 0, bayY + bayH);
      bayGrad.addColorStop(0, 'rgba(70, 24, 40, 0.34)');
      bayGrad.addColorStop(0.35, pal.recess);
      bayGrad.addColorStop(1, 'rgba(255, 214, 188, 0.16)');
      ctx.fillStyle = bayGrad;
      ctx.fillRect(bayX, bayY, bayW, bayH);

      // Pilasters.
      ctx.fillStyle = pal.pilaster;
      ctx.fillRect(x0 + 1, y0, cellW * 0.09, cellH);
      ctx.fillRect(x0 + cellW * 0.9, y0, cellW * 0.09, cellH);
      ctx.fillStyle = pal.pilasterShade;
      ctx.fillRect(x0 + cellW * 0.085, y0, 2, cellH);
      ctx.fillRect(x0 + cellW * 0.9 - 2, y0, 2, cellH);

      // Base and capital blocks.
      ctx.fillStyle = pal.trim;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(x0 + cellW * 0.07, y0 + cellH * 0.06, cellW * 0.12, 4);
      ctx.fillRect(x0 + cellW * 0.81, y0 + cellH * 0.06, cellW * 0.12, 4);
      ctx.globalAlpha = 1;

      // Small round medallion.
      ctx.strokeStyle = pal.trim;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x0 + cellW / 2, y0 + cellH * 0.095, cellW * 0.055, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Arched window.
      const ww = cellW * 0.46;
      const wh = cellH * 0.56;
      const wx = x0 + (cellW - ww) / 2;
      const wy = y0 + cellH * 0.17 + (r === rows - 1 ? 2 : 0);
      const lit = rng() < 0.3;

      archPath(ctx, wx, wy, ww, wh);
      if (lit) {
        const lg = ctx.createLinearGradient(0, wy, 0, wy + wh);
        lg.addColorStop(0, pal.lit1);
        lg.addColorStop(0.55, pal.lit2);
        lg.addColorStop(1, '#9a452f');
        ctx.fillStyle = lg;
      } else {
        const dg = ctx.createLinearGradient(0, wy, 0, wy + wh);
        dg.addColorStop(0, pal.dark2);
        dg.addColorStop(1, pal.dark);
        ctx.fillStyle = dg;
      }
      ctx.fill();

      // Lattice inside the window.
      ctx.save();
      archPath(ctx, wx, wy, ww, wh);
      ctx.clip();
      ctx.strokeStyle = lit ? 'rgba(92, 38, 30, 0.55)' : 'rgba(255, 198, 162, 0.34)';
      ctx.lineWidth = 1.6;
      for (let k = 1; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(wx + (ww * k) / 3, wy);
        ctx.lineTo(wx + (ww * k) / 3, wy + wh);
        ctx.stroke();
      }
      for (let k = 1; k < 5; k++) {
        ctx.beginPath();
        ctx.moveTo(wx, wy + (wh * k) / 5);
        ctx.lineTo(wx + ww, wy + (wh * k) / 5);
        ctx.stroke();
      }
      ctx.restore();

      archPath(ctx, wx, wy, ww, wh);
      ctx.strokeStyle = pal.trim;
      ctx.lineWidth = 4;
      ctx.stroke();

      // Balcony slab and brackets.
      ctx.fillStyle = pal.trim;
      ctx.fillRect(wx - cellW * 0.11, wy + wh + 3, ww + cellW * 0.22, 7);
      ctx.fillStyle = 'rgba(70, 24, 40, 0.35)';
      ctx.fillRect(wx - cellW * 0.09, wy + wh + 10, ww + cellW * 0.18, 4);
      ctx.fillStyle = pal.pilaster;
      const brackets = 4;
      for (let b = 0; b < brackets; b++) {
        const bx = wx - cellW * 0.08 + ((ww + cellW * 0.16) * b) / (brackets - 1);
        ctx.fillRect(bx - 2, wy + wh + 13, 4, 8);
      }

      // Side mini niches for a honeycomb feel.
      const sw = cellW * 0.11;
      const sh = cellH * 0.2;
      for (const side of [0, 1]) {
        const sxx = side === 0 ? x0 + cellW * 0.115 : x0 + cellW * 0.885 - sw;
        const syy = y0 + cellH * 0.42;
        archPath(ctx, sxx, syy, sw, sh);
        ctx.fillStyle = pal.dark;
        ctx.globalAlpha = 0.75;
        ctx.fill();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = pal.trim;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  return finishTexture(canvas, { repeat: false });
}

/* ------------------------------------------------------------------ */
/* Haveli wall tile                                                   */
/* ------------------------------------------------------------------ */

const HAVELI_PALETTES = {
  rose: { wall: '#d67f73', top: '#e09688', dark: '#ae5b60', recess: '#9c4d57', trim: '#f9dec0', accent: '#2e7a78' },
  ochre: { wall: '#d39a59', top: '#e2ae6e', dark: '#b37a43', recess: '#9d663b', trim: '#ffe8c5', accent: '#2d5f7d' },
  cream: { wall: '#e3c39f', top: '#edd3b3', dark: '#bd9a7c', recess: '#a58369', trim: '#fff2de', accent: '#8a4e3e' },
  terracotta: { wall: '#b96354', top: '#ca7665', dark: '#924944', recess: '#803d3e', trim: '#f5cfad', accent: '#2c6d6b' },
};

export function createHaveliTile(variant = 'rose') {
  const S = 256;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const rng = seededRandom(variant.length * 97 + 11);
  const pal = HAVELI_PALETTES[variant] || HAVELI_PALETTES.rose;

  const bg = ctx.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, pal.top);
  bg.addColorStop(1, pal.wall);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(${rng() > 0.5 ? '255, 236, 212' : '70, 28, 36'}, ${0.025 + rng() * 0.05})`;
    ctx.fillRect(rng() * S, rng() * S, 1 + rng() * 6, 1 + rng() * 2);
  }

  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      const x0 = c * 128;
      const y0 = r * 128;
      // Horizontal string course.
      ctx.fillStyle = pal.trim;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(x0, y0 + 2, 128, 5);
      ctx.globalAlpha = 1;

      // Pilasters.
      ctx.fillStyle = pal.trim;
      ctx.globalAlpha = 0.42;
      ctx.fillRect(x0 + 6, y0, 7, 128);
      ctx.fillRect(x0 + 115, y0, 7, 128);
      ctx.globalAlpha = 1;

      // Window niche.
      const ww = 56;
      const wh = 72;
      const wx = x0 + 36;
      const wy = y0 + 24;
      archPath(ctx, wx, wy, ww, wh);
      ctx.fillStyle = pal.recess;
      ctx.fill();
      const lit = rng() < 0.35;
      if (lit) {
        ctx.save();
        archPath(ctx, wx, wy, ww, wh);
        ctx.clip();
        const lg = ctx.createLinearGradient(0, wy, 0, wy + wh);
        lg.addColorStop(0, '#ffd894');
        lg.addColorStop(1, '#e78745');
        ctx.fillStyle = lg;
        ctx.fillRect(wx, wy, ww, wh);
        ctx.strokeStyle = 'rgba(86, 36, 28, 0.55)';
        ctx.lineWidth = 2;
        for (let k = 1; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(wx + (ww * k) / 3, wy);
          ctx.lineTo(wx + (ww * k) / 3, wy + wh);
          ctx.stroke();
        }
        for (let k = 1; k < 4; k++) {
          ctx.beginPath();
          ctx.moveTo(wx, wy + (wh * k) / 4);
          ctx.lineTo(wx + ww, wy + (wh * k) / 4);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        ctx.save();
        archPath(ctx, wx, wy, ww, wh);
        ctx.clip();
        ctx.fillStyle = pal.accent;
        ctx.globalAlpha = 0.82;
        ctx.fillRect(wx, wy + wh * 0.52, ww, wh * 0.5);
        ctx.strokeStyle = 'rgba(255, 232, 204, 0.34)';
        ctx.lineWidth = 2;
        for (let k = 1; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(wx + (ww * k) / 3, wy);
          ctx.lineTo(wx + (ww * k) / 3, wy + wh);
          ctx.stroke();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
      }
      archPath(ctx, wx, wy, ww, wh);
      ctx.strokeStyle = pal.trim;
      ctx.lineWidth = 7;
      ctx.stroke();

      // Little chhajja (eave) and brackets.
      ctx.fillStyle = pal.trim;
      ctx.fillRect(wx - 12, wy + wh + 4, ww + 24, 7);
      ctx.fillStyle = 'rgba(58, 22, 32, 0.3)';
      ctx.fillRect(wx - 8, wy + wh + 11, ww + 16, 4);
      ctx.fillStyle = pal.trim;
      for (let b = 0; b < 4; b++) {
        ctx.fillRect(wx - 6 + b * 18, wy + wh + 15, 4, 8);
      }

      // Flower motif over the window.
      ctx.strokeStyle = pal.trim;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x0 + 64, y0 + 14, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  return finishTexture(canvas, { repeat: true });
}

/* ------------------------------------------------------------------ */
/* Jaali screen (transparent lattice)                                 */
/* ------------------------------------------------------------------ */

export function createJaaliTexture() {
  const S = 256;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const tile = S / 2;
  const line = (width, color) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
  };

  // Rotated lattice inside each 128px tile.
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      const ox = c * tile;
      const oy = r * tile;
      line(13, '#5f3640');
      ctx.strokeRect(ox + 3, oy + 3, tile - 6, tile - 6);
      line(9, '#f4c9a8');
      ctx.strokeRect(ox + 3, oy + 3, tile - 6, tile - 6);

      ctx.save();
      ctx.translate(ox + tile / 2, oy + tile / 2);
      ctx.rotate(Math.PI / 4);
      // Diamond frame.
      const half = 38;
      line(12, '#5f3640');
      ctx.strokeRect(-half, -half, half * 2, half * 2);
      line(8, '#f8d4b3');
      ctx.strokeRect(-half, -half, half * 2, half * 2);
      // Inner diamond.
      ctx.rotate(-Math.PI / 4);
      line(7, '#f1bf9d');
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.stroke();
      // Flower.
      ctx.fillStyle = '#ffb23e';
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 9, Math.sin(a) * 9, 5.5, 3.4, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1f9e93';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Corner beads.
      ctx.fillStyle = '#f8d4b3';
      for (const [dx, dy] of [
        [16, 16],
        [tile - 16, 16],
        [16, tile - 16],
        [tile - 16, tile - 16],
      ]) {
        ctx.beginPath();
        ctx.arc(ox + dx, oy + dy, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return finishTexture(canvas, { repeat: true });
}

/* ------------------------------------------------------------------ */
/* Props                                                              */
/* ------------------------------------------------------------------ */

export function createWoodTexture() {
  const S = 256;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const rng = seededRandom(909);
  const planks = ['#9b6538', '#8d5930', '#a36d3f', '#915c33', '#a87140'];
  const ph = S / 5;
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = planks[i];
    ctx.fillRect(0, i * ph, S, ph);
    ctx.fillStyle = 'rgba(50, 24, 10, 0.5)';
    ctx.fillRect(0, i * ph, S, 3);
    ctx.fillStyle = 'rgba(255, 208, 148, 0.12)';
    ctx.fillRect(0, i * ph + 3, S, 3);
    for (let k = 0; k < 14; k++) {
      ctx.strokeStyle = `rgba(64, 32, 14, ${0.1 + rng() * 0.16})`;
      ctx.lineWidth = 1 + rng() * 1.4;
      const y = i * ph + 8 + rng() * (ph - 16);
      const x = rng() * S;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 22, y + (rng() - 0.5) * 6, x + 40 + rng() * 40, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(38, 20, 10, 0.6)';
    ctx.beginPath();
    ctx.arc(18, i * ph + ph / 2, 3, 0, Math.PI * 2);
    ctx.arc(S - 18, i * ph + ph / 2, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Metal corners / straps.
  ctx.fillStyle = '#5d4a3d';
  ctx.fillRect(0, 0, 14, S);
  ctx.fillRect(S - 14, 0, 14, S);
  ctx.fillStyle = 'rgba(255, 220, 170, 0.18)';
  ctx.fillRect(0, 0, 4, S);
  ctx.fillRect(S - 14, 0, 4, S);
  return finishTexture(canvas, { repeat: false });
}

export function createStripeTexture(colorA, colorB, stripes = 8) {
  const S = 128;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const w = S / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * w, 0, w + 1, S);
  }
  // Cloth shading.
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.2)');
  g.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  g.addColorStop(1, 'rgba(20, 8, 26, 0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return finishTexture(canvas, { repeat: true });
}

export function createSignTexture(text, background = '#0f766e', foreground = '#fff1d6') {
  const W = 320;
  const H = 104;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  roundedRect(ctx, 4, 4, W - 8, H - 8, 18);
  ctx.fillStyle = background;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffd27d';
  ctx.stroke();
  roundedRect(ctx, 14, 14, W - 28, H - 28, 10);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 241, 214, 0.5)';
  ctx.stroke();

  ctx.fillStyle = foreground;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 54;
  ctx.font = `bold ${size}px Georgia, 'Times New Roman', serif`;
  while (ctx.measureText(text).width > W - 60 && size > 24) {
    size -= 2;
    ctx.font = `bold ${size}px Georgia, 'Times New Roman', serif`;
  }
  ctx.fillText(text, W / 2, H / 2 + 3);

  ctx.fillStyle = '#ffb23e';
  for (const x of [30, W - 30]) {
    ctx.beginPath();
    ctx.arc(x, H / 2, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  return finishTexture(canvas, { repeat: false });
}

/* ------------------------------------------------------------------ */
/* Effects and overlays                                               */
/* ------------------------------------------------------------------ */

export function createGlowTexture() {
  const S = 64;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.25, 'rgba(255, 236, 190, 0.9)');
  g.addColorStop(0.6, 'rgba(255, 170, 80, 0.35)');
  g.addColorStop(1, 'rgba(255, 140, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return finishTexture(canvas, { repeat: false });
}

export function createFlashTexture() {
  const S = 64;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.translate(S / 2, S / 2);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, 'rgba(255, 255, 238, 1)');
  g.addColorStop(0.3, 'rgba(255, 216, 130, 0.9)');
  g.addColorStop(1, 'rgba(255, 130, 40, 0)');
  ctx.fillStyle = g;
  // Four-point star.
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, -31);
    ctx.quadraticCurveTo(4, -8, 31, 0);
    ctx.quadraticCurveTo(4, 8, 0, 31);
    ctx.quadraticCurveTo(-4, 8, -31, 0);
    ctx.quadraticCurveTo(-4, -8, 0, -31);
    ctx.fill();
    if (i === 0) {
      ctx.fillStyle = 'rgba(255, 240, 200, 0.8)';
    }
    ctx.rotate(-Math.PI / 2 + Math.PI / 4);
  }
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 252, 235, 1)';
  ctx.fill();
  return finishTexture(canvas, { repeat: false });
}

export function createPetalTexture() {
  const S = 32;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.55, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return finishTexture(canvas, { repeat: false });
}

export function createSoftCircleTexture() {
  return createPetalTexture();
}
