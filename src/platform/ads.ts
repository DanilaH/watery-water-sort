import {Capacitor,registerPlugin,type PluginListenerHandle} from '@capacitor/core';
export type InterstitialResult={status:'shown'|'unavailable'|'failed'|'closed'|'returned'};
const native=registerPlugin<{addListener(eventName:string,listener:()=>void):Promise<PluginListenerHandle>;prepare():Promise<void>;bannerDiagnostics():Promise<{text?:string}>;show():Promise<InterstitialResult>;returnFromInterstitial():Promise<void>;banner(o:{visible:boolean;slot?:{x:number;y:number;width:number;height:number};viewport?:{width:number;height:number}}):Promise<{heightCss?:number;status?:string;safeLeftCss?:number;safeRightCss?:number;safeBottomCss?:number}>}>('WaterAds');
const surface=registerPlugin<{icons(o:{top:boolean;bottom:boolean}):Promise<void>}>('WaterSurface');
export class Ads{
 private lastSurface='';
 surface(top:boolean,bottom:boolean){const key=top+':'+bottom;if(!this.native||key===this.lastSurface)return;this.lastSurface=key;void surface.icons({top,bottom}).catch(()=>{if(this.lastSurface===key)this.lastSurface='';});}
 readonly native=Capacitor.isNativePlatform();
 private frame=0;private epoch=0;private busy=false;private again=false;private visible=false;private geometry='';private reserved=0;
 constructor(private slot:HTMLElement){
  if(!this.native)return;
  // Native placement can complete after resize, focus loss or a new inset.
  // Invalidate the outstanding reply even when the scene is still eligible.
  const invalidate=()=>{this.epoch++;this.schedule();};
  try{void native.addListener('ready',invalidate).catch(()=>{});}catch{}
  new ResizeObserver(invalidate).observe(slot);
  for(const event of ['focus','blur','resize','scroll'])window.addEventListener(event,invalidate,{passive:true});
  document.addEventListener('visibilitychange',invalidate);
 }
 async bannerDiagnostics(){if(!this.native)return;try{return (await native.bannerDiagnostics()).text;}catch{return;}}
 prepare(){this.schedule();if(this.native)try{void native.prepare().catch(()=>{});}catch{}}
 async show():Promise<InterstitialResult>{if(!this.native)return {status:'unavailable'};try{return await native.show();}catch{return {status:'failed'};}}
 async returnFromInterstitial(){if(this.native)try{await native.returnFromInterstitial();}catch{/* Normal dismissal still owns the pending show. */}}
 banner(visible:boolean){if(this.visible!==visible){this.visible=visible;this.epoch++;this.schedule();}}
 private schedule(){if(this.frame||!this.native)return;this.frame=requestAnimationFrame(()=>{this.frame=0;void this.update();});}
 private async update(){
  if(this.busy){this.again=true;return;}this.busy=true;const epoch=this.epoch;
  try{const r=this.slot.getBoundingClientRect();const view=document.documentElement.getBoundingClientRect();const geometry=`${view.width}x${view.height}:${r.width}`;const geometryChanged=geometry!==this.geometry;if(geometryChanged){this.geometry=geometry;this.reserved=0;}const result=await native.banner({visible:this.visible&&!document.hidden&&document.hasFocus(),slot:{x:r.x,y:r.y,width:r.width,height:r.height},viewport:{width:view.width,height:view.height}});
   if(epoch===this.epoch){
    const app=document.documentElement;
    for(const [side,inset,limit] of [['left',result.safeLeftCss,view.width],['right',result.safeRightCss,view.width],['bottom',result.safeBottomCss,view.height]] as const){
     if(inset===undefined||!Number.isFinite(inset)||inset<0||inset>=limit/3)continue;
     const name=`--banner-safe-${side}`,value=`${inset}px`;
     if(app.style.getPropertyValue(name)!==value){app.style.setProperty(name,value);this.again=true;}
    }
   }
   if(epoch===this.epoch&&result.heightCss&&Number.isFinite(result.heightCss)){// Never shrink a fitted slot on ordinary callbacks: fractional native edge rounding can otherwise oscillate by one CSS pixel.
   // The first successful measurement also owns the CSS reservation. Only a
   // genuinely changed viewport may negotiate a smaller row.
   if(this.visible&&result.status==='placed'&&(!geometryChanged||!this.slot.style.getPropertyValue('--banner-height'))){this.reserved=Math.max(this.reserved,r.height);}
   const height=Math.max(this.reserved,Math.ceil(result.heightCss));this.reserved=height;if(height>=1&&height<view.height/2&&this.slot.style.getPropertyValue('--banner-height')!==height+'px'){this.slot.style.setProperty('--banner-height',height+'px');document.documentElement.style.setProperty('--banner-height',height+'px');this.again=true;}}
  }catch{/* Native/no-fill never blocks the game. */}finally{this.busy=false;if(this.again){this.again=false;this.schedule();}}
 }
}
