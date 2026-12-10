// Lettering as geometry: each stroke segment becomes a thin raised strip on a plane, so a road name or
// a number is part of the mesh, in its own material, at any size, with no texture or font file.

import { MeshWriter } from '@ee/mesh';
import { glyph } from './font.ts';

type V3 = readonly [number, number, number];

export interface TextOptions {
  /** World position of the text's reference point (see align), on the surface. */
  origin: V3;
  /** Unit direction of reading. */
  right: V3;
  /** Unit direction of the letters' up. */
  up: V3;
  /** Cap height, metres. */
  height: number;
  /** Stroke width as a share of the cap height. Default 0.11. */
  weight?: number;
  /** How far the strokes stand off the surface, metres. Default 0.004. */
  relief?: number;
  /** Extra space between letters as a share of the cap height. Default 0.2. */
  tracking?: number;
  align?: 'left' | 'center' | 'right';
}

export function textWidth(text: string, height: number, tracking = 0.2): number {
  let w = 0;
  const chars = [...text];
  chars.forEach((c, i) => {
    w += glyph(c).width * height;
    if (i < chars.length - 1) w += tracking * height;
  });
  return w;
}

/** Write text into the writer's current material. The face looks along right x up. */
export function writeText(w: MeshWriter, text: string, o: TextOptions): void {
  const h = o.height;
  const stroke = (o.weight ?? 0.11) * h;
  const relief = o.relief ?? 0.004;
  const tracking = o.tracking ?? 0.2;
  const total = textWidth(text, h, tracking);
  const start = o.align === 'center' ? -total / 2 : o.align === 'right' ? -total : 0;
  const R = o.right, U = o.up;
  const N: V3 = [R[1] * U[2] - R[2] * U[1], R[2] * U[0] - R[0] * U[2], R[0] * U[1] - R[1] * U[0]];
  // local (u along reading, v up, n out of the surface) -> world
  const frame = new Float64Array([R[0], R[1], R[2], 0, U[0], U[1], U[2], 0, N[0], N[1], N[2], 0, o.origin[0], o.origin[1], o.origin[2], 1]);
  w.push().transform(frame);
  let x = start;
  for (const ch of text) {
    const g = glyph(ch);
    for (const s of g.strokes) {
      for (let i = 0; i + 1 < s.length; i++) {
        const [ax, ay] = s[i]!, [bx, by] = s[i + 1]!;
        const ux = (bx - ax) * h, uy = (by - ay) * h;
        const len = Math.hypot(ux, uy);
        if (len < 1e-6) continue;
        const cx = x + ((ax + bx) / 2) * h, cy = ((ay + by) / 2) * h;
        const angle = Math.atan2(uy, ux);
        const c = Math.cos(angle), sn = Math.sin(angle);
        // rotate about local n (z) and translate, then a strip: long in u, stroke wide in v, relief deep in n
        w.push().transform(new Float64Array([c, sn, 0, 0, -sn, c, 0, 0, 0, 0, 1, 0, cx, cy, relief / 2, 1]));
        w.box(0, 0, 0, len + stroke * 0.9, stroke, relief);
        w.pop();
      }
    }
    x += (g.width + tracking) * h;
  }
  w.pop();
}
