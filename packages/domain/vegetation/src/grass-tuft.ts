import {Rng,deriveSeed} from '@ee/random';
import {MeshWriter} from '@ee/mesh';
import {material,srgb} from '@ee/material';
import type {AssetDescriptor} from '@ee/asset';
import {norm,type V3} from './util.ts';

/** Broad arching leaves share a rooted fan, rather than filling the world with unrelated lines. */
export const grassTuft: AssetDescriptor={
 id:'vegetation.grass-tuft',version:'1.0.0',tier:'generator',
 description:'Directional broad-blade grass fans with overlapping silhouettes, seasonal color and lighter undersides interpreted by foliage.tuft.',
 frame:'origin on soil, +Y up; individual blade roots carry seasonal pivots',
 params:{
  radius:{type:'number',default:1.2,min:.3,max:3,description:'tile half-width, metres'},
  density:{type:'number',default:1,min:.2,max:3,description:'number of rooted fans per tile area'},
  height:{type:'number',default:.65,min:.2,max:1.2,description:'typical arch height, metres'},
  winterCover:{type:'number',default:.25,min:0,max:1,description:'fraction emerging in midwinter'},
 },
 budget:{triangles:20000},
 build({seed,params}){
  const w=new MeshWriter().material('foliage.tuft');
  const radius=params.radius as number, height=params.height as number;
  const count=Math.max(1,Math.round(radius*radius*3*(params.density as number)));
  const grid=Math.ceil(Math.sqrt(count));
  const palette=['#b0a782','#79a343','#699442','#a39b4d'].map(srgb);
  for(let t=0;t<count;t++){
   const rng=new Rng(deriveSeed(seed,'fan',t));
   const x=((t%grid+rng.range(.15,.85))/grid*2-1)*radius;
   const z=((Math.floor(t/grid)+rng.range(.15,.85))/grid*2-1)*radius;
   const heading=rng.range(0,Math.PI*2), fanHeight=height*rng.range(.65,1.25);
   const blades=rng.int(7,12);
   const tone=rng.range(.86,1.06);
   for(let b=0;b<blades;b++){
    const a=heading+(b/(blades-1)-.5)*2.2+rng.range(-.2,.2);
    const dx=Math.cos(a), dz=Math.sin(a), sx=-dz, sz=dx;
    const root:V3=[x+rng.range(-.09,.09),-.025,z+rng.range(-.09,.09)];
    const h=fanHeight*rng.range(.65,1.1), reach=h*rng.range(.65,1.1);
    const width=h*rng.range(.055,.1), dither=rng.range(.02,.96);
    const rows:number[][]=[];
    for(let j=0;j<=4;j++){
     const f=j/4;
     // A low dark root, broad middle and long swept tip make a readable overlapping silhouette.
     const y=h*(1.65*f-.92*f*f), out=reach*f*f;
     const half=width*(.22+.95*Math.sin(Math.PI*f))*(1-f*.65);
     const presence=[params.winterCover as number,.85,1,.9];
     const keys=palette.map((c,k)=>[c[0]*tone*(.5+.5*f),c[1]*tone*(.5+.5*f),c[2]*tone*(.5+.5*f),presence[k]!] as [number,number,number,number]);
     w.seasons(keys,dither,{centre:root});
     const normal=norm([-dx*.35,1,-dz*.35]);
     const c:V3=[root[0]+dx*out,root[1]+y,root[2]+dz*out];
     if(j===4){
      const tip=w.vertex(c,normal);
      w.tri(rows[3]![0]!,tip,rows[3]![1]!);
     }else{
      const row=[w.vertex([c[0]+sx*half,c[1],c[2]+sz*half],normal),w.vertex([c[0]-sx*half,c[1],c[2]-sz*half],normal)];
      if(j>0)w.quad(rows[j-1]![0]!,row[0]!,row[1]!,rows[j-1]![1]!);
      rows.push(row);
     }
    }
   }
  }
  return {mesh:w.build(),materials:[material('foliage.tuft','#ffffff',{roughness:.95})]};
 }
};
