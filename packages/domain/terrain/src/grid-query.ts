import type {MeshData} from '@ee/mesh';
import {normalFromHeight,type TerrainQuery} from './contract.ts';
import type {GridRegion} from './mesher.ts';
/** Query the exact rendered triangles, rather than the higher-frequency analytic terrain beneath. */
export function gridTerrainQuery(mesh:MeshData,region:GridRegion):TerrainQuery {
 const heightAt=(x:number,z:number)=>{
  const u=Math.max(0,Math.min(region.cols,(x-region.x0)/region.width*region.cols));
  const v=Math.max(0,Math.min(region.rows,(z-region.z0)/region.depth*region.rows));
  const c=Math.min(region.cols-1,Math.floor(u)),r=Math.min(region.rows-1,Math.floor(v));
  const tx=u-c,tz=v-r,i=r*(region.cols+1)+c;
  const h=(j:number)=>mesh.positions[j*3+1]!;
  return tx>=tz?h(i)*(1-tx)+h(i+1)*(tx-tz)+h(i+region.cols+2)*tz:h(i)*(1-tz)+h(i+region.cols+2)*tx+h(i+region.cols+1)*(tz-tx);
 };
 return {heightAt,normalAt:(x,z)=>normalFromHeight(heightAt,x,z,.08)};
}
