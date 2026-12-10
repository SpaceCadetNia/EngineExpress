/** Event-driven rendering: no RAF polling while paused/hidden, one coalesced redraw after input. */
export function createFrameLoop(opts:{
 request:(callback:(now:number)=>void)=>number;cancel:(id:number)=>void;
 draw:(dt:number,advance:boolean)=>Promise<void>;onError:(error:unknown)=>void;
 moving:boolean;paused:boolean;visible?:boolean;fps?:number;
}){
 let paused=opts.paused,visible=opts.visible??true,dirty=false,busy=false;
 let pending:number|undefined,last:number|undefined,presented=-Infinity;
 const schedule=()=>{if(visible&&!busy&&pending===undefined&&(dirty||(opts.moving&&!paused)))pending=opts.request(frame);};
 const frame=async(now:number)=>{
  pending=undefined;
  if(!visible)return;
  if(now-presented<1000/(opts.fps??30)){schedule();return;}
  const advance=opts.moving&&!paused;
  if(!dirty&&!advance)return;
  const dt=last===undefined?0:Math.min(.1,Math.max(0,(now-last)/1000));
  last=now;presented=now;dirty=false;busy=true;
  try{await opts.draw(dt,advance);}catch(error){visible=false;opts.onError(error);}
  finally{busy=false;schedule();}
 };
 return {
  invalidate(){dirty=true;schedule();},
  setPaused(value:boolean){paused=value;last=undefined;if(pending!==undefined){opts.cancel(pending);pending=undefined;}schedule();},
  setVisible(value:boolean){visible=value;last=undefined;if(pending!==undefined){opts.cancel(pending);pending=undefined;}if(value){dirty=true;schedule();}},
 };
}
