/** Priority-flood survey: depressions fill to their lowest escape saddle; outer edges are open. */
export function drainage(heights: Float64Array, resolution: number) {
  const stride = resolution + 1, count = stride * stride;
  if (heights.length !== count || resolution < 2 || !Number.isInteger(resolution) || heights.some(h => !Number.isFinite(h))) throw new Error('Invalid drainage grid');
  const filled = new Float64Array(heights), downstream = new Int32Array(count).fill(-1);
  const seen = new Uint8Array(count), rank = new Int32Array(count), order: number[] = [], heap: number[] = [];
  const less = (a: number, b: number) => filled[a]! < filled[b]! || (filled[a] === filled[b] && a < b);
  const push = (id: number) => {
    heap.push(id); let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i]!, heap[p]!)) break; [heap[i], heap[p]] = [heap[p]!, heap[i]!]; i = p; }
  };
  const pop = () => {
    const id = heap[0]!, end = heap.pop()!;
    if (heap.length) {
      heap[0] = end; let i = 0;
      while (true) { let child = i * 2 + 1; if (child >= heap.length) break;
        if (child + 1 < heap.length && less(heap[child + 1]!, heap[child]!)) child++;
        if (!less(heap[child]!, heap[i]!)) break;
        [heap[i], heap[child]] = [heap[child]!, heap[i]!]; i = child;
      }
    }
    return id;
  };
  const neighbours = (i: number, visit: (j: number, run: number) => void) => {
    const row = Math.floor(i / stride), col = i % stride;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const r = row + dz, c = col + dx;
      if ((dx || dz) && r >= 0 && c >= 0 && r <= resolution && c <= resolution) visit(r * stride + c, Math.hypot(dx, dz));
    }
  };
  for (let i = 0; i < count; i++) if (i < stride || i >= count - stride || i % stride === 0 || i % stride === resolution) { seen[i] = 1; push(i); }
  while (heap.length) {
    const i = pop(); rank[i] = order.length; order.push(i);
    neighbours(i, j => { if (!seen[j]) { seen[j] = 1; filled[j] = Math.max(heights[j]!, filled[i]!); downstream[j] = i; push(j); } });
  }
  // Prefer steepest descent where available. Across filled flats, the flood parent supplies an
  // acyclic route towards the spill; raw elevation may rise there because the cell is under water.
  for (const i of order) {
    if (downstream[i] === -1) continue;
    let steepest = 0;
    neighbours(i, (j, run) => { const fall = (filled[i]! - filled[j]!) / run;
      if (rank[j]! < rank[i]! && fall > steepest) { steepest = fall; downstream[i] = j; }
    });
  }
  const flow = new Float64Array(count).fill(1), catchments = new Int32Array(count), depth = new Float64Array(count);
  for (const i of order) { catchments[i] = downstream[i] === -1 ? i : catchments[downstream[i]!]!; depth[i] = filled[i]! - heights[i]!; }
  for (let k = order.length - 1; k >= 0; k--) { const i = order[k]!, j = downstream[i]!; if (j >= 0) flow[j]! += flow[i]!; }
  return { filled, depth, downstream, flow, catchments };
}
