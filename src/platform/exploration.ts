import {Capacitor,registerPlugin} from '@capacitor/core';
const native=registerPlugin<{exploration():Promise<{enabled:boolean}>;addListener(name:string,fn:(s:{enabled:boolean})=>void):Promise<unknown>}>('WaterSurface');
export async function reflectExploration(host:HTMLElement){
 if(!Capacitor.isNativePlatform())return;
 let change=0;
 const apply=(s:{enabled:boolean})=>host.classList.toggle('explore-by-touch',s.enabled===true);
 try{await native.addListener('explorationChanged',s=>{change++;apply(s);});const revision=change,s=await native.exploration();if(revision===change)apply(s);}catch{/* Keyboard and virtual clicks still work without the native service. */}
}
