export * from './contract.ts';
export { checkTerrainQuery, checkTerrainSurface, type Report as TerrainReport } from './conformance.ts';
export { corridor, projectOnPath, type CorridorSpec, type PathProjection } from './corridor.ts';
export { meshTerrainGrid, type GridRegion } from './mesher.ts';
export { fieldQuery, fieldTerrain, ROLLING_HILLS } from './impl/field-query.ts';
export { snow, snowSurface, DEFAULT_SNOW, type SnowParams } from './impl/snow.ts';
export { seasonal, seasonalSurface, DEFAULT_SEASONAL, type SeasonalParams } from './impl/seasonal.ts';
export { terrainPatch } from './patch-asset.ts';
export { valley, basin, type ValleySpec, type BasinSpec } from './shapers.ts';
export { meshLake, waterMaterial, waterRibbon } from './water.ts';

export { pastoralPlan } from './land-use.ts';
export { pastoral } from './impl/pastoral.ts';
export { terrainGuidance, isolines, guidedSurface, type TerrainGuidance, type MapSegment } from './guidance.ts';
export { drainage } from './drainage.ts';
export { meshDepressionWater } from './basin-water.ts';
export { groundwaterMap, moistureHabitat, DEFAULT_GROUNDWATER, type GroundwaterParams, type GroundwaterMap, type GroundwaterData, type WaterReach } from './groundwater.ts';
export {snowCover, meshSnowCover, snowPatchThreshold, type SnowCoverParams, type SnowCover} from './snow-cover.ts';
export {gridTerrainQuery} from './grid-query.ts';
