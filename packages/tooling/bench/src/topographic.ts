import type { LandscapeData } from '@ee/scene';

export interface MapLayers { geology: boolean; hydrology: boolean; territories: boolean }

/** Canvas2D intentionally needs no WebGPU adapter: the map is an agent-readable CPU survey. */
export function drawTopographic(canvas: any, land: LandscapeData, layers: MapLayers, mode: 'topo' | 'groundwater' = 'topo') {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  const margin = 48, side = Math.min(H - 100, W - 300), scale = side / land.size;
  const px = (x: number) => margin + (x + land.size / 2) * scale;
  const py = (z: number) => 50 + (z + land.size / 2) * scale;
  const stride = land.resolution + 1, step = land.size / land.resolution;
  const heights = land.heights, low = Math.min(...heights), high = Math.max(...heights);
  ctx.fillStyle = '#f5f1e7'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#293b33'; ctx.font = '600 22px system-ui'; ctx.fillText(mode === 'groundwater' ? 'LANDSCAPE / GROUNDWATER & GROWTH' : 'LANDSCAPE / TERRAIN SURVEY', margin, 30);
  for (let r = 0; r < land.resolution; r++) for (let c = 0; c < land.resolution; c++) {
    const i = r * stride + c, h = heights[i]!, elevation = (h - low) / Math.max(1, high - low);
    const gx = (heights[i + 1]! - h) / step, gz = (heights[i + stride]! - h) / step;
    const shade = Math.max(0.72, Math.min(1.13, 1 - gx * 0.3 - gz * 0.35));
    const green = Math.log(land.flow[i]! + 1) / Math.log(80);
    const rgb = [208 + elevation * 12 - green * 15, 222 - elevation * 24 - green * 8, 174 - elevation * 18 - green * 9].map(v => Math.round(Math.max(0, Math.min(255, v * shade))));
    if (mode === 'groundwater' && land.groundwater) {
      const moisture = land.groundwater.moisture[i]!;
      const dry = [221, 198, 151], wet = [53, 126, 102];
      for (let k = 0; k < 3; k++) rgb[k] = Math.round((dry[k]! + (wet[k]! - dry[k]!) * moisture) * shade);
    }
    ctx.fillStyle = layers.hydrology && land.depth[i]! > 0.3 ? '#80bec8' : `rgb(${rgb.join(',')})`;
    ctx.fillRect(px(c * step - land.size / 2), py(r * step - land.size / 2), side / land.resolution + 0.5, side / land.resolution + 0.5);
  }
  const stroke = (a: readonly number[], b: readonly number[], color: string, width: number) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(px(a[0]!), py(a[1]!)); ctx.lineTo(px(b[0]!), py(b[1]!)); ctx.stroke();
  };
  for (const s of land.contours) stroke(s.a, s.b, s.level % 50 === 0 ? '#856346' : '#ab8966', s.level % 50 === 0 ? 1.1 : 0.45);
  const labels = new Set<string>();
  const labelPoints: [number, number][] = [];
  for (const s of land.contours.filter(s => s.level % 50 === 0)) {
    const x = px(s.a[0]), y = py(s.a[1]), key = `${Math.floor(x / 150)},${Math.floor(y / 110)}`;
    if (labelPoints.some(p => Math.hypot(p[0] - x, p[1] - y) < 80) || labels.has(key) || x < margin + 15 || y < 70 || x > margin + side - 35 || y > side + 30) continue;
    labelPoints.push([x, y]); labels.add(key); ctx.font = '10px system-ui'; ctx.lineWidth = 3; ctx.strokeStyle = '#ecedcf'; ctx.strokeText(`${s.level} m`, x, y); ctx.fillStyle = '#785237'; ctx.fillText(`${s.level} m`, x, y);
  }
  if (layers.geology) { ctx.setLineDash([5, 4]); for (const s of land.contacts) stroke(s.a, s.b, '#a4719b', 1); ctx.setLineDash([]); }
  if (layers.hydrology) {
    ctx.setLineDash([3, 3]); for (const s of land.divides) stroke(s.a, s.b, '#985d45', 1.4); ctx.setLineDash([]);
    for (let i = 0; i < land.flow.length; i++) {
      const j = land.downstream[i]!;
      if (j < 0 || land.flow[i]! < 30 || land.depth[i]! > 0.3) continue;
      stroke([i % stride * step - land.size / 2, Math.floor(i / stride) * step - land.size / 2], [j % stride * step - land.size / 2, Math.floor(j / stride) * step - land.size / 2], '#3b8eab', Math.min(2.5, 0.5 + Math.log(land.flow[i]!) * 0.2));
    }
  }
  if (layers.territories) for (const s of land.territories) stroke(s.a, s.b, '#435748', 0.9);
  for (const [name, path] of Object.entries(land.paths)) {
    for (let i = 1; i < path.length; i++) stroke([path[i - 1]![0], path[i - 1]![2]], [path[i]![0], path[i]![2]], name === 'river' ? '#277f9b' : '#303432', name === 'river' ? 2.8 : 2);
  }
  ctx.strokeStyle = '#8e9984'; ctx.lineWidth = 1; ctx.strokeRect(margin, 50, side, side);
  const lx = margin + side + 28;
  ctx.fillStyle = '#293b33'; ctx.font = '600 15px system-ui'; ctx.fillText(mode === 'groundwater' ? 'WATER GUIDES GROWTH' : 'READING THE LAND', lx, 78);
  const entries = [['#856346', 'Contours · 10 m'], ['#a4719b', 'Geological contacts'], ['#985d45', 'Watershed divides'], ['#3b8eab', 'Accumulated drainage'], ['#80bec8', 'Basins at spill level'], ['#435748', 'Field / grazing limits'], ['#303432', 'Railway'], ['#277f9b', 'Authored river'], ['#c74027', 'Train position']];
  ctx.font = '12px system-ui';
  entries.forEach(([color, text], i) => { const y = 112 + i * 30; ctx.fillStyle = color; ctx.fillRect(lx, y - 8, 16, 3); ctx.fillStyle = '#455248'; ctx.fillText(text, lx + 24, y); });
  if (mode === 'groundwater') {
    for (let k = 0; k < 180; k++) { const t = k / 179; ctx.fillStyle = 'rgb(' + [221 + (53 - 221) * t, 198 + (126 - 198) * t, 151 + (102 - 151) * t].map(Math.round).join(',') + ')'; ctx.fillRect(lx + k, 365, 1, 12); }
    ctx.fillStyle = '#455248'; ctx.font = '11px system-ui'; ctx.fillText('Dry / sparse', lx, 395); ctx.fillText('Moist / dense', lx + 105, 395);
  }
  ctx.fillStyle = '#657064'; ctx.font = '11px system-ui';
  (mode === 'groundwater' ? ['Estimated shallow soil moisture.', 'Water level + distance + runoff;', 'ridges reduce moisture spread.', 'Damp soil supports trees and grass.', 'Open water excludes planting.'] : ['Geology is a procedural model.', 'Drainage assumes open map edges.', 'Filled basins show potential water;', 'rainfall and soil are not simulated.', 'Human boundaries can cross contours.']).forEach((text, i) => ctx.fillText(text, lx, 410 + i * 18));
  ctx.font = '600 14px system-ui'; ctx.fillStyle = '#293b33'; ctx.fillText('N ↑  (−Z)', lx, 550);
  const bar = 500 * scale; ctx.fillRect(margin, side + 72, bar, 3); ctx.font = '11px system-ui'; ctx.fillText('0', margin, side + 90); ctx.fillText('500 m', margin + bar - 30, side + 90);
  return { viewport: { left: margin, top: 50, size: side, worldSize: land.size }, mode, moistCells: land.groundwater?.moisture.filter(v => v >= 0.45).length ?? 0, layers: { ...layers }, contours: land.contours.length, geologicalContacts: land.contacts.length, watershedDivides: land.divides.length, wetCells: land.depth.filter(v => v > 0.3).length, territories: land.territories.length, elevation: [low, high] };
}
