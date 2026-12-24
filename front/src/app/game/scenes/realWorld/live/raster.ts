/**
 * Small drawing and image-analysis tools on plain arrays (no canvas, no DOM): the renderer of the
 * real world map runs in a Web Worker and in the unit tests alike.
 */
export type Point = [number, number];

/** Remainder that is never negative (as in Python). */
export const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Stable pseudo-random number from a position: the same place always gets the same detail. */
export const hash = (x: number, y: number, seed = 0) =>
  (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(seed, 83492791)) & 0x7fffffff;

/** Fills a polygon in `target` (width x height cells); the points are shifted by (-ox, -oy). */
export function fillPolygon(
  target: Uint8Array | Uint16Array,
  width: number,
  height: number,
  points: Point[],
  value: number,
  ox = 0,
  oy = 0
) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    minY = Math.min(minY, y - oy);
    maxY = Math.max(maxY, y - oy);
  }
  const crossings: number[] = [];
  for (let y = Math.max(0, Math.ceil(minY)); y <= Math.min(height - 1, Math.floor(maxY)); y++) {
    crossings.length = 0;
    for (let k = 0, j = points.length - 1; k < points.length; j = k++) {
      const ya = points[j][1] - oy;
      const yb = points[k][1] - oy;
      if ((ya <= y && y < yb) || (yb <= y && y < ya)) {
        const xa = points[j][0] - ox;
        const xb = points[k][0] - ox;
        crossings.push(xa + ((y - ya) / (yb - ya)) * (xb - xa));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.round(crossings[k]));
      const to = Math.min(width - 1, Math.round(crossings[k + 1]));
      if (to >= from) {
        target.fill(value, y * width + from, y * width + to + 1);
      }
    }
  }
}

/**
 * Calls `visit` for every cell closer than width / 2 to the line (a cell can be visited twice);
 * the points are shifted by (-ox, -oy).
 */
export function strokeLine(
  width: number,
  height: number,
  points: Point[],
  lineWidth: number,
  visit: (index: number) => void,
  ox = 0,
  oy = 0
) {
  const radius = Math.max(lineWidth / 2, 0.5);
  const radius2 = radius * radius;
  for (let k = 0; k + 1 < points.length || (k === 0 && points.length === 1); k++) {
    const xa = points[k][0] - ox;
    const ya = points[k][1] - oy;
    const next = points[Math.min(k + 1, points.length - 1)];
    const xb = next[0] - ox;
    const yb = next[1] - oy;
    const dx = xb - xa;
    const dy = yb - ya;
    const length2 = dx * dx + dy * dy;
    const x0 = Math.max(0, Math.floor(Math.min(xa, xb) - radius));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(xa, xb) + radius));
    const y0 = Math.max(0, Math.floor(Math.min(ya, yb) - radius));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(ya, yb) + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let t = length2 ? ((x - xa) * dx + (y - ya) * dy) / length2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - xa - t * dx;
        const ey = y - ya - t * dy;
        if (ex * ex + ey * ey <= radius2) {
          visit(y * width + x);
        }
      }
    }
  }
}

/** Removes `iterations` rings of cells from a mask (4 neighbours); `border` is the value outside. */
export function erode(mask: Uint8Array, width: number, height: number, iterations = 1, border = 0): Uint8Array {
  let current = mask;
  for (let n = 0; n < iterations; n++) {
    const next = new Uint8Array(current.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (
          current[i] &&
          (x > 0 ? current[i - 1] : border) &&
          (x < width - 1 ? current[i + 1] : border) &&
          (y > 0 ? current[i - width] : border) &&
          (y < height - 1 ? current[i + width] : border)
        ) {
          next[i] = 1;
        }
      }
    }
    current = next;
  }
  return current;
}

/** Adds `iterations` rings of cells to a mask (4 neighbours). */
export function dilate(mask: Uint8Array, width: number, height: number, iterations = 1): Uint8Array {
  let current = mask;
  for (let n = 0; n < iterations; n++) {
    const next = new Uint8Array(current.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (
          current[i] ||
          (x > 0 && current[i - 1]) ||
          (x < width - 1 && current[i + 1]) ||
          (y > 0 && current[i - width]) ||
          (y < height - 1 && current[i + width])
        ) {
          next[i] = 1;
        }
      }
    }
    current = next;
  }
  return current;
}

/** Groups of connected cells of a mask: label of every cell (0 = outside) and size of every group. */
export function label(mask: Uint8Array, width: number, height: number, diagonals = false) {
  const labels = new Int32Array(mask.length);
  const sizes: number[] = [0];
  const stack = new Int32Array(mask.length);
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) {
      continue;
    }
    const id = sizes.length;
    let size = 0;
    let top = 0;
    stack[top++] = start;
    labels[start] = id;
    while (top) {
      const i = stack[--top];
      size++;
      const x = i % width;
      const y = (i - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || (!diagonals && dx && dy)) {
            continue;
          }
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
            continue;
          }
          const j = ny * width + nx;
          if (mask[j] && !labels[j]) {
            labels[j] = id;
            stack[top++] = j;
          }
        }
      }
    }
    sizes.push(size);
  }
  return { labels, sizes };
}

/**
 * Distance of every cell of the mask to the nearest cell outside it (0 outside the mask).
 * With `closed`, the outside of the array counts as outside the mask.
 */
export function distanceToOutside(mask: Uint8Array, width: number, height: number, closed: boolean): Float64Array {
  const pad = closed ? 1 : 0;
  const w = width + 2 * pad;
  const h = height + 2 * pad;
  const INF = 1e12;
  const grid = new Float64Array(w * h);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      grid[(y + pad) * w + x + pad] = mask[y * width + x] ? INF : 0;
    }
  }
  const size = Math.max(w, h);
  const f = new Float64Array(size);
  const d = new Float64Array(size);
  const v = new Int32Array(size);
  const z = new Float64Array(size + 1);
  const pass = (n: number) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s: number;
      do {
        const p = v[k];
        s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
      } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) {
        k++;
      }
      const p = v[k];
      d[q] = (q - p) * (q - p) + f[p];
    }
  };
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      f[y] = grid[y * w + x];
    }
    pass(h);
    for (let y = 0; y < h; y++) {
      grid[y * w + x] = d[y];
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      f[x] = grid[y * w + x];
    }
    pass(w);
    for (let x = 0; x < w; x++) {
      grid[y * w + x] = d[x];
    }
  }
  const out = new Float64Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      out[y * width + x] = Math.sqrt(grid[(y + pad) * w + x + pad]);
    }
  }
  return out;
}

/** Gaussian blur (edges mirrored). */
export function blur(values: Float64Array, width: number, height: number, sigma: number): Float64Array {
  const radius = Math.floor(4 * sigma + 0.5);
  const kernel: number[] = [];
  let sum = 0;
  for (let k = -radius; k <= radius; k++) {
    kernel.push(Math.exp((-k * k) / (2 * sigma * sigma)));
    sum += kernel[kernel.length - 1];
  }
  const mirror = (k: number, n: number) => {
    while (k < 0 || k >= n) {
      k = k < 0 ? -k - 1 : 2 * n - 1 - k;
    }
    return k;
  };
  const tmp = new Float64Array(values.length);
  const out = new Float64Array(values.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        acc += kernel[k + radius] * values[y * width + mirror(x + k, width)];
      }
      tmp[y * width + x] = acc / sum;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        acc += kernel[k + radius] * tmp[mirror(y + k, height) * width + x];
      }
      out[y * width + x] = acc / sum;
    }
  }
  return out;
}
