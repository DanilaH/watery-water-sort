import {Capacitor,registerPlugin} from '@capacitor/core';
export type Touch='ui'|'select'|'accept'|'color'|'victory'|'collect'|'land'|'colorRise'|'colorSeal'|'victoryRise'|'victoryPeak'|'ice'|'reveal';
const native=registerPlugin<{
 configure(options:{epoch:number;enabled:boolean}):Promise<void>;
 impact(options:{event:Touch;heavy:boolean;epoch:number;issuedAt:number}):Promise<void>;
}>('FeelHaptics');

const priority=(event:Touch)=>event.startsWith('victory')?3:event.startsWith('color')||event==='ice'?2:event==='accept'?1:0;
/** No scheduled patterns. A pending bridge call never owns an input or gameplay lock. */
export class TouchFeedback{
 private active=true;
 private paused=false;
 private epoch=0;
 private configured?:Promise<boolean>;
 private last=-Infinity;
 private rank=0;
 get enabled(){return this.active;}
 set enabled(value:boolean){if(this.active!==value){this.active=value;this.refresh();}}
 get blocked(){return this.paused;}
 set blocked(value:boolean){if(this.paused!==value){this.paused=value;this.refresh();}}
 private available(){return this.active&&!this.paused&&!document.hidden;}
 refresh(){
  this.epoch=Math.max(this.epoch+1,Date.now()*1000);
  this.last=-Infinity;
  if(!Capacitor.isNativePlatform())return;
  try{
   this.configured=native.configure({epoch:this.epoch,enabled:this.available()}).then(()=>true,()=>false);
  }catch{this.configured=undefined;}
 }
 play(event:Touch,heavy=false){
  if(!this.available()||!Capacitor.isNativePlatform())return;
  if(!this.configured)this.refresh();
  const now=performance.now(),rank=priority(event);
  if(rank<=this.rank&&now-this.last<(this.rank>=2&&rank<this.rank?95:25))return;
  this.last=now;this.rank=rank;
  const epoch=this.epoch,issuedAt=Date.now();
  void this.configured?.then(ok=>{
   const age=Date.now()-issuedAt;
   if(!ok||epoch!==this.epoch||!this.available()||age<0||age>120||this.last!==now||this.rank!==rank)return;
   return native.impact({event,heavy,epoch,issuedAt});
  }).catch(()=>{});
 }
}
