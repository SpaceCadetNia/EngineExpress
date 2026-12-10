import { buildScene, type SceneSpec, type BuildOptions } from '@ee/scene';
import { transferBuffers } from './loading.ts';
import { standardCatalog } from '@ee/catalog';

declare const self: any;

self.onmessage = (event: { data: { spec: SceneSpec; recipes: BuildOptions['recipes']; analysisOnly: boolean } }) => {
  try {
    const { spec, recipes, analysisOnly } = event.data;
    const scene = buildScene(spec, { catalog: standardCatalog(), ...(recipes ? { recipes } : {}), analysisOnly, onProgress: (fraction, stage) => self.postMessage({ type: 'progress', fraction, stage }) });
    self.postMessage({ type: 'scene', scene }, transferBuffers(scene));
  } catch (error) { self.postMessage({ type: 'error', error: error instanceof Error ? error.message : String(error) }); }
};
