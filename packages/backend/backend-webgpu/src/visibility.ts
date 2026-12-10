export type Box={center:[number,number,number];half:[number,number,number]};
export type Plane=[number,number,number,number];
export function meshBox(positions:Float32Array):Box{
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let v=0;v<positions.length;v++) {const k=v%3;lo[k]=Math.min(lo[k]!,positions[v]!);hi[k]=Math.max(hi[k]!,positions[v]!);}
 return {center:lo.map((x,k)=>(x+hi[k]!)/2) as Box['center'],half:lo.map((x,k)=>(hi[k]!-x)/2) as Box['half']};
}
export function transformBox(box:Box,m:ArrayLike<number>,verticalPadding=0):Box{
 const c=box.center,h=box.half;
 return {center:[0,1,2].map(r=>m[r]!*c[0]+m[4+r]!*c[1]+m[8+r]!*c[2]+m[12+r]!) as Box['center'],half:[0,1,2].map(r=>Math.abs(m[r]!)*h[0]+Math.abs(m[4+r]!)*h[1]+Math.abs(m[8+r]!)*h[2]+(r===1?verticalPadding:0)+.5) as Box['half']};
}
/** WebGPU clip space: -w <= x,y <= w and 0 <= z <= w. */
export function frustumPlanes(m:ArrayLike<number>):Plane[]{
 const row=(r:number)=>[m[r]!,m[4+r]!,m[8+r]!,m[12+r]!] as Plane;
 const a=row(0),b=row(1),c=row(2),d=row(3);
 const combine=(x:Plane,y:Plane,sign:number)=>x.map((v,i)=>v+sign*y[i]!) as Plane;
 return [combine(d,a,1),combine(d,a,-1),combine(d,b,1),combine(d,b,-1),c,combine(d,c,-1)];
}
export function boxVisible(box:Box,planes:Plane[]):boolean{
 return planes.every(p=>p[0]*box.center[0]+p[1]*box.center[1]+p[2]*box.center[2]+p[3]+Math.abs(p[0])*box.half[0]+Math.abs(p[1])*box.half[1]+Math.abs(p[2])*box.half[2]>=0);
}
export function grassInRange(box:Box,camera:readonly number[],far:number):boolean{
 if(far<=0)return true;
 const dx=Math.max(0,Math.abs(box.center[0]-camera[0]!)-box.half[0]),dz=Math.max(0,Math.abs(box.center[2]-camera[2]!)-box.half[2]);
 return dx*dx+dz*dz<=far*far;
}
export function maxSeasonPresence(keys:readonly number[],phase:number):number{
 const p=((phase%1)+1)%1*4,seg=Math.floor(p),f=Math.max(0,Math.min(1,((p%1)-.2)/.6)),t=f*f*(3-2*f);
 return keys[seg]!*(1-t)+keys[(seg+1)%4]!*t;
}
/** Enclose the shader's root seating on the rendered grid, including steep/cut terrain. */
export function seatBox(box:Box,instanceY:number,ground:{size:number;resolution:number;heights:ArrayLike<number>}):Box{
 const n=ground.resolution;
 const cell=(v:number)=>Math.max(0,Math.min(n,(v/ground.size+.5)*n));
 const x0=Math.floor(cell(box.center[0]-box.half[0])),x1=Math.ceil(cell(box.center[0]+box.half[0]));
 const z0=Math.floor(cell(box.center[2]-box.half[2])),z1=Math.ceil(cell(box.center[2]+box.half[2]));
 let lo=Infinity,hi=-Infinity;
 for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){const h=ground.heights[z*(n+1)+x]!;lo=Math.min(lo,h);hi=Math.max(hi,h);}
 return {center:[box.center[0],box.center[1]-instanceY+(lo+hi)/2,box.center[2]],half:[box.half[0],box.half[1]+(hi-lo)/2,box.half[2]]};
}
