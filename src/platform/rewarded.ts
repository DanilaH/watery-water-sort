import {Capacitor,registerPlugin,type PluginListenerHandle} from '@capacitor/core';
import type {Receipt} from '../core/receipt';
export type {Receipt} from '../core/receipt';
export type AdResult={status:'journal_pending'|'rewarded'|'closed'|'unavailable'|'failed';receipt?:Receipt;wasShown?:boolean};
const bridge=registerPlugin<{addListener(name:'receipt',listener:(receipt:Receipt)=>void):Promise<PluginListenerHandle>;request(o:{level:string}):Promise<AdResult>;pending():Promise<{receipts:Receipt[]}>;ack(o:{token:string}):Promise<void>;returnFromReward():Promise<void>;cancel():Promise<void>}>('WaterRewarded');
export class Rewarded{
 // Late SDK rewards arrive independently of dismissal. The journal remains the
 // fallback if listener setup fails or this WebView is replaced.
 observe(receive:(receipt:Receipt)=>void){
  if(!Capacitor.isNativePlatform())return;
  let disposed=false,handle:PluginListenerHandle|undefined;
  const remove=()=>{void handle?.remove().catch(()=>{});};
  try{void bridge.addListener('receipt',r=>{if(!disposed)receive(r);}).then(listener=>{
   handle=listener;if(disposed)remove();
  }).catch(()=>{});}catch{}
  return ()=>{disposed=true;remove();};
 }
 async request(level:string):Promise<AdResult>{if(!Capacitor.isNativePlatform())return {status:'unavailable'};return bridge.request({level});}
 async pending():Promise<Receipt[]>{if(!Capacitor.isNativePlatform())return [];return (await bridge.pending()).receipts;}
 async ack(token:string){if(Capacitor.isNativePlatform())await bridge.ack({token});}
 async reconcile(){if(Capacitor.isNativePlatform())await bridge.returnFromReward().catch(()=>{});}
 async cancel(){if(Capacitor.isNativePlatform())await bridge.cancel();}
}
