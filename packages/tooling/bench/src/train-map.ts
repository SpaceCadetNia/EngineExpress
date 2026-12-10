import type { TrainMapMarker, SceneData } from '@ee/scene';

export interface MapViewport { left: number; top: number; size: number; worldSize: number }
export function mapPoint(x: number, z: number, view: MapViewport) {
  return { x: view.left + (x / view.worldSize + 0.5) * view.size, y: view.top + (z / view.worldSize + 0.5) * view.size };
}

export function drawTrainMarkers(canvas: any, markers: TrainMapMarker[], view: MapViewport, labels = true) {
  const ctx = canvas.getContext('2d'); ctx.save();
  ctx.beginPath(); ctx.rect(view.left, view.top, view.size, view.size); ctx.clip();
  const positions = markers.map(train => {
    const p = mapPoint(train.x, train.z, view), dx = Math.sin(train.yaw), dy = Math.cos(train.yaw);
    ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.fillStyle = '#ffffffd9'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(p.x + dx * 9, p.y + dy * 9); ctx.lineTo(p.x - dx * 6 + dy * 5, p.y - dy * 6 - dx * 5); ctx.lineTo(p.x - dx * 6 - dy * 5, p.y - dy * 6 + dx * 5); ctx.closePath();
    ctx.fillStyle = '#c74027'; ctx.strokeStyle = '#6b2017'; ctx.lineWidth = 1; ctx.fill(); ctx.stroke();
    if (labels) { ctx.font = '600 11px system-ui'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeText(train.name, p.x + 12, p.y - 8); ctx.fillStyle = '#6b2017'; ctx.fillText(train.name, p.x + 12, p.y - 8); }
    return { name: train.name, x: p.x, y: p.y, worldX: train.x, worldZ: train.z, yaw: train.yaw };
  });
  ctx.restore(); return positions;
}

/** Cached compact relief/contour base; only the marker overlay changes while the train moves. */
export function drawMinimapBase(canvas: any, scene: SceneData) {
  const grid = scene.landscape ?? scene.groundCover!;
  const ctx = canvas.getContext('2d'), n = grid.resolution, stride = n + 1;
  const side = canvas.width - 16, left = 8, top = 8, cell = side / n;
  let low = Infinity, high = -Infinity; for (const height of grid.heights) { low = Math.min(low, height); high = Math.max(high, height); }
  ctx.fillStyle = '#f0eddf'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * stride + c, h = grid.heights[i]!, elevation = (h - low) / Math.max(1, high - low);
    const shade = Math.max(0.7, Math.min(1.15, 1 - (grid.heights[i + 1]! - h + grid.heights[i + stride]! - h) / (grid.size / n) * 0.2));
    const rgb = [202 + elevation * 12, 220 - elevation * 24, 168 - elevation * 12].map(v => Math.round(v * shade));
    ctx.fillStyle = scene.landscape && scene.landscape.depth[i]! > 0.3 ? '#80b7c4' : `rgb(${rgb.join(',')})`; ctx.fillRect(left + c * cell, top + r * cell, cell + 0.5, cell + 0.5);
  }
  const view = { left, top, size: side, worldSize: grid.size };
  const line = (a: number[], b: number[], color: string, width: number) => {
    const p = mapPoint(a[0]!, a[1]!, view), q = mapPoint(b[0]!, b[1]!, view);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  };
  for (const s of scene.landscape?.contours ?? []) if (s.level % 20 === 0) line(s.a, s.b, '#8d785380', 0.6);
  for (const [name, path] of Object.entries(scene.paths ?? scene.landscape?.paths ?? {})) for (let i = 1; i < path.length; i++) line([path[i - 1]![0], path[i - 1]![2]], [path[i]![0], path[i]![2]], name === 'river' ? '#3a879e' : '#354137', name === 'river' ? 2 : 1.5);
  ctx.fillStyle = '#243c32'; ctx.font = 'bold 12px system-ui'; ctx.fillText('N ↑', left + 6, top + 16);
  return view;
}

export function mapViewUrl(query: URLSearchParams, view: string | undefined, time: number, paused: boolean) {
  const next = new URLSearchParams(query); if (view) next.set('view', view); else next.delete('view');
  next.set('time', time.toFixed(3)); next.set('paused', paused ? '1' : '0');
  return '?' + next;
}
