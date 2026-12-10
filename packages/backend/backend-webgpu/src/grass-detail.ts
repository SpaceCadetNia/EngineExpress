// One transition for an entire blade, keyed by the asset's stable piece dither. Both passes use the
// viewing camera, so disappearing blades do not leave a second field of distant shadow texture.
const STAGGER = 0.6;
const TRANSITION = 0.4;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function grassDetailScale(distance: number, near: number, far: number, dither: number): number {
  if (far <= near) return 1;
  return smooth(dither * STAGGER, dither * STAGGER + TRANSITION, 1 - smooth(near, far, distance));
}
export const GRASS_DETAIL_WGSL = /* wgsl */ `
fn grassDetailScale(distance: f32, near: f32, far: f32, dither: f32) -> f32 {
  if (far <= near) { return 1.0; }
  let strength = 1.0 - smoothstep(near, far, distance);
  return smoothstep(dither * ${STAGGER}, dither * ${STAGGER} + ${TRANSITION}, strength);
}
`;
