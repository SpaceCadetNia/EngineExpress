/** Reject missing, black or uniform readbacks before calling a render verified. */
export function inspectFrame(px: Uint8Array, width: number, height: number) {
  if (px.length !== width * height * 4 || px.length === 0) throw new Error('Capture dimensions do not match RGBA pixels');
  let min = 255, max = 0, nonBlack = 0;
  for (let i = 0; i < px.length; i += 4) {
    const light = Math.max(px[i]!, px[i + 1]!, px[i + 2]!);
    min = Math.min(min, light); max = Math.max(max, light);
    if (light > 4) nonBlack++;
  }
  const stats = { min, max, nonBlackFraction: nonBlack / (width * height) };
  if (max - min < 4 || stats.nonBlackFraction < 0.01) throw new Error('Capture is empty or uniform: ' + JSON.stringify(stats));
  return stats;
}
