/** 通用数学/几何/随机工具 */

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

/** 两角最小差，范围 [-PI, PI] */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function dist2(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

export function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.sqrt(dist2(x1, y1, x2, y2));
}

export function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function randInt(min: number, max: number): number {
  return Math.floor(min + Math.random() * (max - min + 1));
}

export function randAngle(): number {
  return Math.random() * Math.PI * 2;
}

export function pickOne<T>(arr: readonly T[]): T | null {
  if (arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)] ?? null;
}

export function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/** 以 center 为中心、总张角 spreadRad 的 count 个均匀角度 */
export function fanAngles(center: number, spreadRad: number, count: number): number[] {
  if (count <= 1) return [center];
  const start = center - spreadRad / 2;
  const step = spreadRad / (count - 1);
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) out.push(start + step * i);
  return out;
}

/** 点是否落在以 (x,y) 为起点、angle 方向、长 range、宽 width 的矩形内 */
export function pointInBeam(
  px: number,
  py: number,
  x: number,
  y: number,
  angle: number,
  range: number,
  width: number,
): boolean {
  const dx = px - x;
  const dy = py - y;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const along = dx * cos + dy * sin;
  if (along < 0 || along > range) return false;
  const lateral = Math.abs(-dx * sin + dy * cos);
  return lateral <= width / 2;
}

/** 线性插值显示用：把 0–1 映射到颜色，返回 0xRRGGBB（仅用于 UI 渐变条） */
export function mixColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(lerp(ar, br, t));
  const g = Math.round(lerp(ag, bg, t));
  const bl = Math.round(lerp(ab, bb, t));
  return (r << 16) | (g << 8) | bl;
}
