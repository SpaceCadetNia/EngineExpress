// The standard catalog: every asset, atmosphere model and terrain surface in this repository's domain
// packages. Adding an asset to the library means adding it to its package and listing it here.

import { createCatalog, type Catalog } from '@ee/scene';
import { analytic } from '@ee/atmosphere';
import { pastoral, seasonal, snow, terrainPatch, waterRibbon } from '@ee/terrain';
import { grassTuft, broadleafV2, floweringGrassV2, floweringGrassV3, broadleaf, floweringGrass, snowConifer, winterBroadleaf } from '@ee/vegetation';
import { telegraphLine, track, trackSnow } from '@ee/railway';
import { berkshire284, steamLoco460, tender6w, tenderTrucks, wheel } from '@ee/rollingstock';

export const standardAssets = [grassTuft, terrainPatch, waterRibbon, winterBroadleaf, snowConifer, broadleaf, broadleafV2, floweringGrass, floweringGrassV2, floweringGrassV3, track, trackSnow, telegraphLine, wheel, steamLoco460, tender6w, berkshire284, tenderTrucks];

export function standardCatalog(): Catalog {
  return createCatalog({ assets: standardAssets, atmospheres: [analytic], surfaces: [snow, seasonal, pastoral] });
}
