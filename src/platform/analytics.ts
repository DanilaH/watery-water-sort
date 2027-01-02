import {Capacitor,registerPlugin} from '@capacitor/core';
export type EventName='level_start'|'level_resume'|'tutorial_first_two_complete'|'tutorial_complete'|'save_recovered'|'extra_tube_offer'|'level_complete'|'level_leave'|'level_restart'|'undo'|'hint_request'|'hint_result'|'reward_request'|'reward_result'|'reward_granted'|'save_error'|'hint_spent'|'hint_shop'|'hint_purchase'|'coins_earned'|'interstitial_request'|'interstitial_result'|'shuffle_request'|'shuffle_result'|'boost_spent'|'boost_purchase'|'next_tap'|'next_foreground'|'boost_offer'|'coins_offer'|'attempt_first_select'|'attempt_first_move'|'attempt_first_color'|'next_input'|'next_decision'|'next_open'|'save_load'|'stall_detected'|'hint_applied'|'attempt_resume_move'|'recovery_offer'|'recovery_result';
export type EventData={level:string;stage:number;moves:number;extra:boolean;revision:number;reason?:string;status?:string;stars?:number;first?:boolean;active_ms?:number;amount?:number;balance?:number;hints?:number;attempt_id?:string;transition_id?:string;source_stage?:number;destination?:string};
export type GameEvent={name:EventName;data:EventData};
const native=registerPlugin<{event(e:GameEvent):Promise<void>;startup(e:{stage:string}):Promise<void>}>('WaterAnalytics');
/** Bounded preview diagnostics, no board, ad token, user ID or durable queue. */
export class Analytics{
 readonly recent:GameEvent[]=[];
 private pending=0;
 private readonly milestones=new Set<string>();
 /** First actions within this loaded document, independent of once-per-attempt metrics. */
 boot(stage:'play'|'board'|'tap'|'move'){
  if(this.milestones.has(stage)||!Capacitor.isNativePlatform())return;
  this.milestones.add(stage);
  try{void native.startup({stage}).catch(()=>{});}catch{/* WebView without the optional plugin */}
 }
 emit(name:EventName,data:EventData){
  const keys=['level','stage','moves','extra','revision','reason','status','stars','first','active_ms','amount','balance','hints','attempt_id','transition_id','source_stage','destination'] as const;
  const event={name,data:Object.fromEntries(keys.filter(k=>{
   const v=data[k];
   return typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v))||(typeof v==='string'&&v.length<=80);
  }).map(k=>[k,data[k]])) as EventData};this.recent.push(event);if(this.recent.length>100)this.recent.shift();
  if(!Capacitor.isNativePlatform()||this.pending>=8)return;
  this.pending++;try{void native.event(event).catch(()=>{}).finally(()=>{this.pending--;});}catch{this.pending--;}
 }
}
