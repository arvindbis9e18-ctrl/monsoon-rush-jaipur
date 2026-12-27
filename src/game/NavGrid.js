/**
 * Grid navigation for bots. Each bot keeps a distance field built with
 * Dijkstra from its current target; the bot walks down the gradient.
 */
const INF = 1e9;
const DIAG = Math.SQRT2;

class MinHeap {
  constructor(capacity) {
    this.ids = new Int32Array(capacity);
    this.keys = new Float32Array(capacity);
    this.size = 0;
  }

  clear() {
    this.size = 0;
  }

  push(id, key) {
    let i = this.size++;
    this.ids[i] = id;
    this.keys[i] = key;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      this.swap(p, i);
      i = p;
    }
  }

  pop() {
    const id = this.ids[0];
    const key = this.keys[0];
    const n = --this.size;
    if (n > 0) {
      this.ids[0] = this.ids[n];
      this.keys[0] = this.keys[n];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < n && this.keys[l] < this.keys[m]) m = l;
        if (r < n && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return { id, key };
  }

  swap(a, b) {
    const ti = this.ids[a];
    this.ids[a] = this.ids[b];
    this.ids[b] = ti;
    const tk = this.keys[a];
    this.keys[a] = this.keys[b];
    this.keys[b] = tk;
  }
}

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, DIAG],
  [1, -1, DIAG],
  [-1, 1, DIAG],
  [-1, -1, DIAG],
];

export class NavGrid {
  constructor(colliders, half, cell = 1, radius = 0.5) {
    this.half = half;
    this.cell = cell;
    this.n = Math.round((half * 2) / cell) + 1;
    this.blocked = new Uint8Array(this.n * this.n);
    this.heap = new MinHeap(this.n * this.n * 2);

    for (let iz = 0; iz < this.n; iz++) {
      for (let ix = 0; ix < this.n; ix++) {
        const x = ix * cell - half;
        const z = iz * cell - half;
        let isBlocked = Math.abs(x) > half - 0.7 || Math.abs(z) > half - 0.7;
        if (!isBlocked) {
          for (const c of colliders) {
            if (!c.bot || c.maxY < 0.6) continue;
            if (
              x + radius > c.minX &&
              x - radius < c.maxX &&
              z + radius > c.minZ &&
              z - radius < c.maxZ
            ) {
              isBlocked = true;
              break;
            }
          }
        }
        this.blocked[iz * this.n + ix] = isBlocked ? 1 : 0;
      }
    }
  }

  toCell(x, z) {
    const ix = Math.max(0, Math.min(this.n - 1, Math.round((x + this.half) / this.cell)));
    const iz = Math.max(0, Math.min(this.n - 1, Math.round((z + this.half) / this.cell)));
    return [ix, iz];
  }

  cellCenter(ix, iz) {
    return { x: ix * this.cell - this.half, z: iz * this.cell - this.half };
  }

  isBlocked(ix, iz) {
    if (ix < 0 || iz < 0 || ix >= this.n || iz >= this.n) return true;
    return this.blocked[iz * this.n + ix] === 1;
  }

  isWalkable(x, z) {
    const [ix, iz] = this.toCell(x, z);
    return !this.isBlocked(ix, iz);
  }

  /** Find the nearest free cell around a world position. */
  nearestFree(x, z) {
    const [sx, sz] = this.toCell(x, z);
    if (!this.isBlocked(sx, sz)) return [sx, sz];
    for (let r = 1; r <= 6; r++) {
      let best = null;
      let bestD = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const ix = sx + dx;
          const iz = sz + dz;
          if (this.isBlocked(ix, iz)) continue;
          const c = this.cellCenter(ix, iz);
          const d = (c.x - x) ** 2 + (c.z - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = [ix, iz];
          }
        }
      }
      if (best) return best;
    }
    return [sx, sz];
  }

  createField() {
    return new Float32Array(this.n * this.n).fill(INF);
  }

  /** Build a distance field toward (tx, tz). Reuses the provided Float32Array. */
  computeField(tx, tz, field = this.createField()) {
    field.fill(INF);
    const n = this.n;
    const [cx, cz] = this.nearestFree(tx, tz);
    const start = cz * n + cx;
    field[start] = 0;
    const heap = this.heap;
    heap.clear();
    heap.push(start, 0);
    const blocked = this.blocked;

    while (heap.size > 0) {
      const { id, key } = heap.pop();
      if (key > field[id] + 1e-4) continue;
      const ix = id % n;
      const iz = (id / n) | 0;
      for (let k = 0; k < 8; k++) {
        const [dx, dz, cost] = DIRS[k];
        const nx = ix + dx;
        const nz = iz + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const nid = nz * n + nx;
        if (blocked[nid]) continue;
        if (dx !== 0 && dz !== 0) {
          // Do not cut corners across blocked cells.
          if (blocked[iz * n + nx] || blocked[nz * n + ix]) continue;
        }
        const nd = key + cost;
        if (nd < field[nid] - 1e-4) {
          field[nid] = nd;
          heap.push(nid, nd);
        }
      }
    }
    return field;
  }

  /**
   * Direction to walk from (x, z) to reduce the distance field.
   * Returns { x, z } unit vector, or null when already at the goal.
   */
  direction(x, z, field) {
    const n = this.n;
    const [ix, iz] = this.toCell(x, z);
    let here = field[iz * n + ix];
    if (here >= INF) {
      const [fx, fz] = this.nearestFree(x, z);
      if (fx === ix && fz === iz) return null;
      const c = this.cellCenter(fx, fz);
      const dx = c.x - x;
      const dz = c.z - z;
      const len = Math.hypot(dx, dz) || 1;
      return { x: dx / len, z: dz / len };
    }
    if (here <= 0.001) return null;
    let best = null;
    let bestCost = here;
    for (let k = 0; k < 8; k++) {
      const [dx, dz, step] = DIRS[k];
      const nx = ix + dx;
      const nz = iz + dz;
      if (this.isBlocked(nx, nz)) continue;
      if (dx !== 0 && dz !== 0 && (this.isBlocked(ix + dx, iz) || this.isBlocked(ix, iz + dz))) {
        continue;
      }
      const val = field[nz * n + nx] + step;
      if (val < bestCost) {
        bestCost = val;
        best = [nx, nz];
      }
    }
    if (!best) return null;
    const c = this.cellCenter(best[0], best[1]);
    let dx = c.x - x;
    let dz = c.z - z;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) {
      // Nudge toward the next cell center if we are already on the boundary.
      const c2 = this.cellCenter(ix, iz);
      dx = c2.x - x + (c.x - c2.x) * 0.6;
      dz = c2.z - z + (c.z - c2.z) * 0.6;
    }
    const l2 = Math.hypot(dx, dz) || 1;
    return { x: dx / l2, z: dz / l2 };
  }

  /** True when a field connects every provided world point to the first point. */
  allConnected(points) {
    const field = this.computeField(points[0].x, points[0].z);
    return points.every((p) => {
      const [ix, iz] = this.toCell(p.x, p.z);
      return field[iz * this.n + ix] < INF;
    });
  }
}
