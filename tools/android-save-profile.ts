// Bundled into the instrumentation APK only. Timings use the real WebView and
// synchronous localStorage, but a separate namespace from the player's save.
import {SaveStore} from '../src/platform/storage';
import {fresh,levels,moved,restarted,validSave} from '../src/core/session';
import {settleEconomy} from '../src/core/economy';
import {campaign} from '../src/core/campaign';

export async function profile(){
 const prefix='qa61-profile-',errors:string[]=[],samples=[];
 const reset=()=>{for(const k of ['water-sort-v1','water-sort-v1-backup'])localStorage.removeItem(prefix+k);};
 try{
  let full=fresh();
  for(let i=0;i<100;i++){
   full={...full,current:campaign[i]};
   for(const m of levels[full.current].witness)full=moved(full,m);
   if(![1,20,100].includes(i+1))continue;
   const fixture=settleEconomy(restarted({...full,current:campaign[0]}));
   if(!validSave(fixture)||fixture.completed.length!==i+1)throw Error('Invalid profile fixture '+i);
   const after=moved(fixture,levels[campaign[0]].witness[0]),ms:number[]=[];
   for(let repeat=0;repeat<16;repeat++){
    // Each repetition starts the same save afresh, without rolling back a live one.
    reset();
    const store=new SaveStore({getItem:k=>localStorage.getItem(prefix+k),setItem:(k,v)=>localStorage.setItem(prefix+k,v)});
    store.write(fixture);await new Promise(resolve=>setTimeout(resolve,0));
    const start=performance.now();store.write(settleEconomy(after));const elapsed=performance.now()-start;
    if(repeat)ms.push(elapsed);
   }
   const sorted=[...ms].sort((a,b)=>a-b);
   samples.push({completed:i+1,bytes:new Blob([JSON.stringify(fixture)]).size,ms,median:sorted[7],p90:sorted[13]});
  }
 }catch(e){errors.push(String(e));}finally{reset();}
 return {scope:'settleEconomy + SaveStore.write; no rendering or input latency',webview:navigator.userAgent,samples,errors};
}
