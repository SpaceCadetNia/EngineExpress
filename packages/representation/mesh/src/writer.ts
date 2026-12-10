// MeshWriter: build MeshData in code. Keeps a transform stack, a current material and a current vertex
// colour; primitives are written in the local frame and come out transformed. Triangles are oriented
// from their vertex normals, so winding can never come out inside-out.

import { identity, multiply, normalMatrix, transformNormal, transformPoint, translation, type Mat4 } from '@ee/math';
import type { MeshData } from './contract.ts';

type V3 = readonly [number, number, number];
export type Rgb = readonly [number, number, number];

/** A growable float buffer: plain arrays of this size churn the garbage collector. */
class Grow {
  data: Float32Array;
  length = 0;
  constructor(cap = 1024) {
    this.data = new Float32Array(cap);
  }
  push3(a: number, b: number, c: number): void {
    if (this.length + 3 > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = a;
    this.data[this.length++] = b;
    this.data[this.length++] = c;
  }
  push(a: number): void {
    if (this.length + 1 > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = a;
  }
}

class GrowU32 {
  data: Uint32Array;
  length = 0;
  constructor(cap = 1024) {
    this.data = new Uint32Array(cap);
  }
  push(v: number): void {
    if (this.length + 1 > this.data.length) {
      const next = new Uint32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = v;
  }
}

export interface TubeOptions {
  /** Sides around the tube. */
  segments: number;
  capStart?: boolean;
  capEnd?: boolean;
}

export class MeshWriter {
  #pos = new Grow();
  #nrm = new Grow();
  #col = new Grow();
  #tris = new Map<string, GrowU32>();
  #material = 'default';
  #color: Rgb = [1, 1, 1];
  #m: Mat4 = identity();
  #n: Float64Array = normalMatrix(this.#m);
  #stack: { m: Mat4; material: string; color: Rgb }[] = [];
  #sea = new Grow();
  #dith = new Grow();
  #keys: number[] | null = null;
  #dither = 0;
  #anyKeys = false;
  #piv = new Grow();
  #piece: { centre: V3; fall: number } | null = null;
  #anyPieces = false;

  // ------------------------------------------------------------------ state

  material(name: string): this {
    this.#material = name;
    return this;
  }

  color(rgb: Rgb): this {
    this.#color = rgb;
    return this;
  }

  /**
   * Season keyframes for the vertices written from now on: four [r, g, b, presence] (midwinter, spring,
   * summer, autumn) and a dither in [0, 1). Pass null to go back to the plain colour all year. Give one
   * leaf or flower one dither so it appears and goes whole. With `piece` (its centre in the current local
   * frame, and how far it falls as it goes) the piece grows and shrinks about that centre instead of
   * popping.
   */
  seasons(keys: readonly (readonly [number, number, number, number])[] | null, dither = 0, piece?: { centre: V3; fall?: number }): this {
    if (piece) {
      const c = transformPoint(this.#m, piece.centre[0], piece.centre[1], piece.centre[2]);
      this.#piece = { centre: [c[0], c[1], c[2]], fall: piece.fall ?? 0 };
      if (!this.#anyPieces) {
        this.#anyPieces = true;
        const P = this.#pos.data;
        for (let v = 0; v < this.#pos.length / 3; v++) { this.#piv.push3(P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!); this.#piv.push(-1); }
      }
    } else this.#piece = null;
    this.#keys = keys ? keys.flatMap((k) => [k[0], k[1], k[2], k[3]]) : null;
    this.#dither = dither;
    if (keys && !this.#anyKeys) {
      // backfill: vertices already written keep their colour all year
      this.#anyKeys = true;
      const C = this.#col.data;
      for (let v = 0; v < this.#col.length / 3; v++) {
        for (let k = 0; k < 4; k++) { this.#sea.push3(C[v * 3]!, C[v * 3 + 1]!, C[v * 3 + 2]!); this.#sea.push(1); }
        this.#dith.push(0);
      }
    }
    return this;
  }

  /** Save transform, material and colour. */
  push(): this {
    this.#stack.push({ m: this.#m, material: this.#material, color: this.#color });
    return this;
  }

  pop(): this {
    const s = this.#stack.pop();
    if (!s) throw new Error('MeshWriter.pop: stack is empty');
    this.#m = s.m;
    this.#n = normalMatrix(s.m);
    this.#material = s.material;
    this.#color = s.color;
    return this;
  }

  /** Apply m in the local frame (current = current * m). */
  transform(m: Mat4): this {
    this.#m = multiply(this.#m, m);
    this.#n = normalMatrix(this.#m);
    return this;
  }

  get vertexCount(): number {
    return this.#pos.length / 3;
  }

  // ------------------------------------------------------------------ raw

  /** One vertex in the local frame. Returns its index. `color` overrides the current colour. */
  vertex(p: V3, n: V3, color?: Rgb): number {
    const [x, y, z] = transformPoint(this.#m, p[0], p[1], p[2]);
    const [nx, ny, nz] = transformNormal(this.#n, n[0], n[1], n[2]);
    const c = color ?? this.#color;
    this.#pos.push3(x, y, z);
    this.#nrm.push3(nx, ny, nz);
    this.#col.push3(c[0], c[1], c[2]);
    if (this.#anyKeys) {
      if (this.#keys) for (const v of this.#keys) this.#sea.push(v);
      else for (let k = 0; k < 4; k++) { this.#sea.push3(c[0], c[1], c[2]); this.#sea.push(1); }
      this.#dith.push(this.#keys ? this.#dither : 0);
    }
    if (this.#anyPieces) {
      if (this.#piece && this.#keys) { this.#piv.push3(...this.#piece.centre); this.#piv.push(this.#piece.fall); }
      else { this.#piv.push3(x, y, z); this.#piv.push(-1); }
    }
    return this.#pos.length / 3 - 1;
  }

  /** A triangle, flipped if needed so its face agrees with its vertex normals. */
  tri(a: number, b: number, c: number): this {
    const P = this.#pos.data;
    const N = this.#nrm.data;
    const ux = P[b * 3]! - P[a * 3]!, uy = P[b * 3 + 1]! - P[a * 3 + 1]!, uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
    const vx = P[c * 3]! - P[a * 3]!, vy = P[c * 3 + 1]! - P[a * 3 + 1]!, vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = N[a * 3]! + N[b * 3]! + N[c * 3]!;
    const ny = N[a * 3 + 1]! + N[b * 3 + 1]! + N[c * 3 + 1]!;
    const nz = N[a * 3 + 2]! + N[b * 3 + 2]! + N[c * 3 + 2]!;
    let list = this.#tris.get(this.#material);
    if (!list) this.#tris.set(this.#material, (list = new GrowU32()));
    if (fx * nx + fy * ny + fz * nz < 0) {
      list.push(a); list.push(c); list.push(b);
    } else {
      list.push(a); list.push(b); list.push(c);
    }
    return this;
  }

  quad(a: number, b: number, c: number, d: number): this {
    return this.tri(a, b, c).tri(a, c, d);
  }

  /** A flat polygon (convex, in order) with one normal. */
  polygon(points: V3[], normal: V3): this {
    const ids = points.map((p) => this.vertex(p, normal));
    for (let i = 1; i + 1 < ids.length; i++) this.tri(ids[0]!, ids[i]!, ids[i + 1]!);
    return this;
  }

  // ------------------------------------------------------------------ primitives

  /** Axis-aligned box centred on (cx, cy, cz) with full sizes (sx, sy, sz). Flat faces. */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): this {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.polygon([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
    this.polygon([[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], [-1, 0, 0]);
    this.polygon([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0]);
    this.polygon([[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], [0, -1, 0]);
    this.polygon([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
    this.polygon([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
    return this;
  }

  /**
   * Surface of revolution around +Y. profile: [radius, y] points running counter-clockwise in the
   * (radius right, y up) plane, i.e. up the outside from bottom to top; that direction puts the normals
   * outward. Smooth shading along the profile except where `creaseDeg` is exceeded. A radius of 0 at
   * either end closes it.
   */
  lathe(profile: readonly (readonly [number, number])[], segments: number, opts: { creaseDeg?: number; arc?: number } = {}): this {
    const crease = Math.cos(((opts.creaseDeg ?? 50) * Math.PI) / 180);
    const arc = opts.arc ?? Math.PI * 2;
    const full = arc >= Math.PI * 2 - 1e-9;
    const cols = full ? segments : segments + 1;
    // 2D normals per profile edge, outward: (dy, -dr) rotated.
    const en: [number, number][] = [];
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, y0] = profile[i]!;
      const [r1, y1] = profile[i + 1]!;
      const dr = r1 - r0, dy = y1 - y0;
      const l = Math.hypot(dr, dy) || 1;
      en.push([dy / l, -dr / l]);
    }
    for (let i = 0; i + 1 < profile.length; i++) {
      // Normal at an end of edge i: averaged with neighbour edge j unless they meet at a crease.
      const end = (j: number): [number, number] => {
        const a = en[i]!;
        const b = en[j];
        if (!b || a[0] * b[0] + a[1] * b[1] < crease) return a;
        const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
        return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
      };
      const n0 = end(i - 1);
      const n1 = end(i + 1);
      const [r0, y0] = profile[i]!;
      const [r1, y1] = profile[i + 1]!;
      if (r0 === 0 && r1 === 0) continue;
      const ring0: number[] = [];
      const ring1: number[] = [];
      for (let s = 0; s < cols; s++) {
        const a = (s / segments) * arc;
        const c = Math.cos(a), sn = Math.sin(a);
        ring0.push(this.vertex([r0 * c, y0, r0 * sn], [n0[0] * c, n0[1], n0[0] * sn]));
        ring1.push(this.vertex([r1 * c, y1, r1 * sn], [n1[0] * c, n1[1], n1[0] * sn]));
      }
      const last = full ? cols : cols - 1;
      for (let s = 0; s < last; s++) {
        const t = (s + 1) % cols;
        this.quad(ring0[s]!, ring0[t]!, ring1[t]!, ring1[s]!);
      }
    }
    return this;
  }

  /** Cylinder (or cone) along +Y from y0 to y1, radii r0 and r1, optional flat caps. */
  cylinder(y0: number, y1: number, r0: number, r1: number, segments: number, caps = true): this {
    const profile: [number, number][] = caps ? [[0, y0], [r0, y0], [r1, y1], [0, y1]] : [[r0, y0], [r1, y1]];
    return this.lathe(profile, segments, { creaseDeg: 30 });
  }

  /** UV sphere. */
  sphere(cx: number, cy: number, cz: number, r: number, segments: number): this {
    const rings = Math.max(3, Math.floor(segments / 2));
    const profile: [number, number][] = [];
    for (let i = 0; i <= rings; i++) {
      const a = -Math.PI / 2 + (i / rings) * Math.PI;
      profile.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    profile[0] = [0, -r];
    profile[rings] = [0, r];
    this.push().transform(translation(cx, cy, cz));
    this.lathe(profile, segments, { creaseDeg: 89 });
    return this.pop();
  }

  /**
   * Tube along a 3D path with smooth normals and parallel-transport frames (no twisting).
   * radius: constant, or a function of the fraction along the path.
   */
  tube(path: readonly V3[], radius: number | ((t: number) => number), opts: TubeOptions): this {
    if (path.length < 2) return this;
    const seg = Math.max(3, opts.segments);
    const rad = typeof radius === 'number' ? () => radius : radius;
    const len: number[] = [0];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!, b = path[i]!;
      len.push(len[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    const total = len[len.length - 1]! || 1;
    const tangent = (i: number): V3 => {
      const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!;
      return norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    };
    // Parallel transport: carry the side vector u along, removing its component along each new tangent.
    const t0 = tangent(0);
    let u = norm(cross(Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], t0));
    const rings: { ids: number[]; pts: V3[] }[] = [];
    for (let i = 0; i < path.length; i++) {
      const t = tangent(i);
      const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
      u = norm([u[0] - d * t[0], u[1] - d * t[1], u[2] - d * t[2]]);
      const v = cross(t, u);
      const r = rad(len[i]! / total);
      const p = path[i]!;
      const ids: number[] = [];
      const pts: V3[] = [];
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        const n: V3 = [u[0] * c + v[0] * sn, u[1] * c + v[1] * sn, u[2] * c + v[2] * sn];
        const q: V3 = [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
        pts.push(q);
        ids.push(this.vertex(q, n));
      }
      rings.push({ ids, pts });
    }
    for (let i = 0; i + 1 < rings.length; i++) {
      const A = rings[i]!.ids, B = rings[i + 1]!.ids;
      for (let s = 0; s < seg; s++) {
        const nS = (s + 1) % seg;
        this.quad(A[s]!, A[nS]!, B[nS]!, B[s]!);
      }
    }
    // Flat caps reuse the ring positions with their own (axial) normals.
    const cap = (i: number, sign: number) => {
      const t = tangent(i);
      const n: V3 = [t[0] * sign, t[1] * sign, t[2] * sign];
      const ring = rings[i]!.pts;
      const c = this.vertex(path[i]!, n);
      const ids = ring.map((q) => this.vertex(q, n));
      for (let s = 0; s < seg; s++) this.tri(c, ids[s]!, ids[(s + 1) % seg]!);
    };
    if (opts.capStart) cap(0, -1);
    if (opts.capEnd) cap(path.length - 1, 1);
    return this;
  }

  /**
   * Sweep a 2D profile along a path. The profile lies in the plane across the path: u to the right of the
   * direction of travel, v up (world up, so the profile stays upright on slopes: right for rails, roads
   * and walls). Each profile edge gets its own vertices, so sharp profiles keep sharp edges.
   */
  sweep(profile: readonly (readonly [number, number])[], path: readonly V3[], opts: { closed?: boolean; scale?: (t: number) => number } = {}): this {
    if (path.length < 2 || profile.length < 2) return this;
    const frames: { p: V3; r: V3; up: V3 }[] = [];
    for (let i = 0; i < path.length; i++) {
      const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!;
      const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const r = norm(cross(t, [0, 1, 0]));
      const up = cross(r, t);
      frames.push({ p: path[i]!, r, up });
    }
    const edges = opts.closed ? profile.length : profile.length - 1;
    const scaleAt = opts.scale ?? (() => 1);
    for (let e = 0; e < edges; e++) {
      const A = profile[e]!;
      const B = profile[(e + 1) % profile.length]!;
      const du = B[0] - A[0], dv = B[1] - A[1];
      const l = Math.hypot(du, dv) || 1;
      // outward normal of the edge for a profile wound counter-clockwise (u right, v up)
      const nu = dv / l, nv = -du / l;
      let prev: [number, number] | null = null;
      for (let fi = 0; fi < frames.length; fi++) {
        const f = frames[fi]!;
        const k = scaleAt(fi / (frames.length - 1));
        const n: V3 = [f.r[0] * nu + f.up[0] * nv, f.r[1] * nu + f.up[1] * nv, f.r[2] * nu + f.up[2] * nv];
        const pa: V3 = [f.p[0] + (f.r[0] * A[0] + f.up[0] * A[1]) * k, f.p[1] + (f.r[1] * A[0] + f.up[1] * A[1]) * k, f.p[2] + (f.r[2] * A[0] + f.up[2] * A[1]) * k];
        const pb: V3 = [f.p[0] + (f.r[0] * B[0] + f.up[0] * B[1]) * k, f.p[1] + (f.r[1] * B[0] + f.up[1] * B[1]) * k, f.p[2] + (f.r[2] * B[0] + f.up[2] * B[1]) * k];
        const ia = this.vertex(pa, n);
        const ib = this.vertex(pb, n);
        if (prev) this.quad(prev[0], prev[1], ib, ia);
        prev = [ia, ib];
      }
    }
    return this;
  }

  // ------------------------------------------------------------------ output

  build(): MeshData {
    const groups: MeshData['groups'] = [];
    let total = 0;
    for (const list of this.#tris.values()) total += list.length;
    const indices = new Uint32Array(total);
    let at = 0;
    for (const [material, list] of [...this.#tris.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (list.length === 0) continue;
      indices.set(list.data.subarray(0, list.length), at);
      groups.push({ material, start: at, count: list.length });
      at += list.length;
    }
    const n = this.#pos.length;
    const out: MeshData = {
      positions: this.#pos.data.slice(0, n),
      normals: this.#nrm.data.slice(0, n),
      colors: this.#col.data.slice(0, n),
      indices,
      groups,
    };
    if (this.#anyKeys) {
      out.seasons = this.#sea.data.slice(0, (n / 3) * 16);
      out.dither = this.#dith.data.slice(0, n / 3);
    }
    if (this.#anyPieces) out.pivots = this.#piv.data.slice(0, (n / 3) * 4);
    return out;
  }
}

function cross(a: V3, b: V3): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: V3): [number, number, number] {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
