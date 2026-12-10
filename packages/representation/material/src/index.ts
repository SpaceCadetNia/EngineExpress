// Contract material.spec@1 — materials as data. A small physically based set every backend can map:
// WebGPU shaders here, RealityKit PhysicallyBasedMaterial or USD PreviewSurface on native platforms.
// Colours are linear RGB in [0, 1]. Write them from sRGB hex with srgb(), never as raw hex maths.

export const MATERIAL_CONTRACT = { id: 'material.spec', version: '1.0.0' } as const;

export type LinearRgb = [number, number, number];

export interface MaterialSpec {
  id: string;
  baseColor: LinearRgb;
  /** 0 mirror-smooth .. 1 fully rough. */
  roughness: number;
  /** 0 dielectric .. 1 metal. */
  metalness: number;
  /** Emitted light, linear RGB, may exceed 1 (lamps, fire). */
  emissive?: LinearRgb;
}

function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** "#rrggbb" (sRGB, as picked in any colour picker) -> linear RGB. */
export function srgb(hex: string): LinearRgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`srgb: expected #rrggbb, got "${hex}"`);
  const v = Number.parseInt(m[1]!, 16);
  return [toLinear(((v >> 16) & 255) / 255), toLinear(((v >> 8) & 255) / 255), toLinear((v & 255) / 255)];
}

export interface MaterialOptions {
  roughness?: number;
  metalness?: number;
  emissive?: LinearRgb;
}

/** Shorthand: material('green', '#1f4d2b', { roughness: 0.4 }). */
export function material(id: string, color: string | LinearRgb, opts: MaterialOptions = {}): MaterialSpec {
  const spec: MaterialSpec = {
    id,
    baseColor: typeof color === 'string' ? srgb(color) : color,
    roughness: opts.roughness ?? 0.7,
    metalness: opts.metalness ?? 0,
  };
  if (opts.emissive) spec.emissive = opts.emissive;
  return spec;
}

export function validateMaterial(m: MaterialSpec): string[] {
  const problems: string[] = [];
  if (!m.id) problems.push('missing id');
  const inUnit = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1;
  if (!m.baseColor.every(inUnit)) problems.push(`${m.id}: baseColor outside [0, 1]`);
  if (!inUnit(m.roughness)) problems.push(`${m.id}: roughness outside [0, 1]`);
  if (!inUnit(m.metalness)) problems.push(`${m.id}: metalness outside [0, 1]`);
  if (m.emissive && !m.emissive.every((v) => Number.isFinite(v) && v >= 0)) problems.push(`${m.id}: emissive must be finite and >= 0`);
  return problems;
}
