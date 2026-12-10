// Shared shape helpers for rolling stock. Local frame for every vehicle: origin on the track centreline
// at rail-head height, +Z forward, +X to the vehicle's left (looking forward), +Y up.

import { rotationX, rotationZ, scaling, translation } from '@ee/math';
import type { MeshWriter } from '@ee/mesh';

/** A lathe profile [radius, axial] revolved around an axis parallel to Z, centred at (x, y), from z0. */
export function latheZ(w: MeshWriter, x: number, y: number, z0: number, profile: [number, number][], segments: number, crease = 40): void {
  // lathe revolves around +Y; rotationX(+90deg) turns +Y onto +Z
  w.push().transform(translation(x, y, z0)).transform(rotationX(Math.PI / 2)).lathe(profile, segments, { creaseDeg: crease }).pop();
}

/** A lathe profile revolved around an axis parallel to X (wheels, axles), centred at (x, y, z). */
export function latheX(w: MeshWriter, x: number, y: number, z: number, profile: [number, number][], segments: number, mirror = false, crease = 40, arc?: number): void {
  // rotationZ(-90deg) turns +Y onto +X
  w.push().transform(translation(x, y, z));
  if (mirror) w.transform(scaling(-1, 1, 1));
  w.transform(rotationZ(-Math.PI / 2));
  w.lathe(profile, segments, arc === undefined ? { creaseDeg: crease } : { creaseDeg: crease, arc });
  w.pop();
}

/**
 * Loft between cross-sections along Z: each section is a closed ring of [x, y] points at a z. All
 * sections have the same point count. Faces are flat-shaded per quad, which suits sheet metal.
 */
export function loftZ(w: MeshWriter, sections: { z: number; ring: [number, number][] }[], caps = true): void {
  for (let s = 0; s + 1 < sections.length; s++) {
    const A = sections[s]!, B = sections[s + 1]!;
    const n = A.ring.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a: [number, number, number] = [A.ring[i]![0], A.ring[i]![1], A.z];
      const b: [number, number, number] = [A.ring[j]![0], A.ring[j]![1], A.z];
      const c: [number, number, number] = [B.ring[j]![0], B.ring[j]![1], B.z];
      const d: [number, number, number] = [B.ring[i]![0], B.ring[i]![1], B.z];
      // outward normal: from the ring's centroid through the edge midpoint, in the section plane,
      // tilted by the loft's slope (computed from the quad itself)
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const cx = A.ring.reduce((s2, p) => s2 + p[0], 0) / n, cy = A.ring.reduce((s2, p) => s2 + p[1], 0) / n;
      const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy;
      if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1;
      w.polygon([a, b, c, d], [nx / l, ny / l, nz / l]);
    }
  }
  if (caps) {
    for (const [sec, dir] of [[sections[0]!, -1], [sections[sections.length - 1]!, 1]] as const) {
      w.polygon(sec.ring.map(([x, y]) => [x, y, sec.z] as [number, number, number]), [0, 0, dir]);
    }
  }
}

/** Points of a circle of radius r centred at (cx, cy), counter-clockwise, n points. */
export function circle(cx: number, cy: number, r: number, n: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number];
  });
}

/** A rectangle with its top corners rounded, centred on x = 0, from y0 to y1 (convex, CCW). */
export function roundTop(width: number, y0: number, y1: number, radius: number, steps = 4): [number, number][] {
  const hw = width / 2;
  const r = Math.min(radius, hw, y1 - y0);
  const pts: [number, number][] = [[hw, y0], [hw, y1 - r]];
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push([hw - r + Math.cos(a) * r, y1 - r + Math.sin(a) * r]);
  }
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI / 2 + (i / steps) * (Math.PI / 2);
    pts.push([-hw + r + Math.cos(a) * r, y1 - r + Math.sin(a) * r]);
  }
  pts.push([-hw, y0]);
  // drop the duplicated corner points
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1]) > 1e-6);
}
