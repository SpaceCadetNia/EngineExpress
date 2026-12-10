import type { SceneSpec, SceneData, BuildOptions } from '@ee/scene';

declare const document: any;
declare const Worker: any;
declare function requestAnimationFrame(cb: () => void): number;

export function showLoading(percent: number, stage: string) {
  const bar = document.querySelector('#load-progress');
  if (bar) bar.value = Math.round(percent);
  const label = document.querySelector('#load-stage'); if (label) label.textContent = stage;
  const value = document.querySelector('#load-percent'); if (value) value.textContent = Math.round(percent) + '%';
}
export function finishLoading(error?: string) {
  const loading = document.querySelector('#loading'); if (!loading) return;
  if (error) { showLoading(0, 'Could not load the scene: ' + error); loading.setAttribute('role', 'alert'); }
  else loading.hidden = true;
}
export const paintLoading = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/** CPU assembly runs off the UI thread so progress and browser controls keep painting. */
export function assembleScene(spec: SceneSpec, recipes: BuildOptions['recipes'], analysisOnly: boolean, progress: (fraction: number, stage: string) => void): Promise<SceneData> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./scene-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event: any) => {
      const message = event.data;
      if (message.type === 'progress') progress(message.fraction, message.stage);
      if (message.type === 'scene') { worker.terminate(); resolve(message.scene); }
      if (message.type === 'error') { worker.terminate(); reject(new Error(message.error)); }
    };
    worker.onerror = (event: any) => { worker.terminate(); reject(new Error(event.message || 'Scene worker failed')); };
    worker.postMessage({ spec, recipes, analysisOnly });
  });
}

export function transferBuffers(value: unknown): ArrayBuffer[] {
  const found = new Set<ArrayBuffer>(), seen = new Set<object>();
  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (ArrayBuffer.isView(value)) { if (value.buffer instanceof ArrayBuffer) found.add(value.buffer); }
    else for (const item of Object.values(value)) visit(item);
  };
  visit(value); return [...found];
}
