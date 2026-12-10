const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export const SNOW_COLOR=[0.8713671192,0.8962693534,0.9559733532] as const;
export function snowTint(amount:number):number{return smooth(0,.4,amount);}
export function snowCoverage(amount:number,threshold:number,depth=1):number{
 return depth<=.002?0:smooth(threshold-.12,threshold+.18,amount)*smooth(0,.35,amount);
}
export const SNOW_TRANSITION_WGSL=/* wgsl */ `
fn isSnowCover()->bool{return material.foliage.z < -0.5 && material.foliage.z > -1.5;}
fn isSnowGround()->bool{return material.foliage.z < -1.5 && material.foliage.z > -2.5;}
fn isSnowPiece()->bool{return material.foliage.z < -2.5;}
fn snowPieceCoverage(amount:f32,dither:f32)->f32{
 return smoothstep(dither*0.6-0.05,dither*0.6+0.35,amount)*smoothstep(0.0,0.35,amount);
}
fn snowPieceScale(amount:f32,dither:f32)->f32{return smoothstep(dither*0.5,dither*0.5+0.5,amount);}
fn snowTint(amount:f32)->f32{return smoothstep(0.0,0.4,amount);}
fn snowCoverage(amount:f32,threshold:f32,depth:f32)->f32{
 if(depth<=0.002){return 0.0;}
 return smoothstep(threshold-0.12,threshold+0.18,amount)*smoothstep(0.0,0.35,amount);
}
fn groundField(p:vec2f,offset:u32)->f32{
 let n=u32(ground.info.y);
 let uv=clamp((p/ground.info.x+0.5)*f32(n),vec2f(0.0),vec2f(f32(n)));
 let cell=min(vec2u(floor(uv)),vec2u(n-1u));let t=uv-vec2f(cell);let i=offset+cell.y*(n+1u)+cell.x;
 let a=ground.heights[i];let e=ground.heights[i+n+2u];
 if(t.x>=t.y){return a*(1.0-t.x)+ground.heights[i+1u]*(t.x-t.y)+e*t.y;}
 return a*(1.0-t.y)+e*t.x+ground.heights[i+n+1u]*(t.y-t.x);
}
fn snowAt(p:vec2f)->f32{
 let n=u32(ground.info.y)+1u;let size=n*n;
 return snowCoverage(frame.params.w,groundField(p,size*18u),groundField(p,size*17u));
}
fn snowPlace(p:vec3f,pivot:vec4f,m:mat4x4f)->vec4f{
 var w=m*vec4f(p,1.0);
 let root=m*vec4f(pivot.xyz,1.0);
 // Matching terrain subdivisions keep the shallow blanket above the same triangles as the soil.
 w.y=groundHeight(w.xz)+0.015+max(0.0,w.y-root.y)*frame.params.w;
 return w;
}
fn snowOverlayAlpha(world:vec3f)->f32{
 let distance=length(frame.camPos.xyz-world);
 if(distance>=400.0){return 0.0;}
 return snowAt(world.xz)*(1.0-smoothstep(200.0,400.0,distance));
}
`;
