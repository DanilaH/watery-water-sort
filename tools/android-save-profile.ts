// Instrumentation APK only. Never replace the player's primary or backup.
import {SaveStore} from '../src/platform/storage';
import {activeKey,attempt,fresh,goalFor,moved,seededRestart,validSave} from '../src/core/session';
import {settleEconomy} from '../src/core/economy';
import {campaign,continuation} from '../src/core/campaign';
import {solveHint} from '../src/core/hintSolver';
import {totalStars} from '../src/core/progress';

export async function profile(){
 const prefix='qa64-profile-',errors:string[]=[],samples=[];
 const reset=()=>{for(const k of ['water-sort-v1','water-sort-v1-backup'])localStorage.removeItem(prefix+k);};
 const storage={getItem:(k:string)=>localStorage.getItem(prefix+k),setItem:(k:string,v:string)=>localStorage.setItem(prefix+k,v)};
 const yieldFrame=()=>new Promise(resolve=>setTimeout(resolve,0));
 try{
  let full=fresh();
  for(const [i,current] of campaign.entries()){
   if(i%10===0)await yieldFrame();
   full=seededRestart({...full,current});
   const solution=solveHint(attempt(full).board,goalFor(full),activeKey(full));
   if(solution.status!=='FOUND'||solution.nodes)throw Error('Missing prepared route at '+(i+1));
   for(const m of solution.path)full=moved(full,m);
   if(![1,20,100,300,500].includes(i+1))continue;
   if(!validSave(full)||full.completed.length!==i+1||continuation(full)!==campaign[i+1])throw Error('Invalid profile fixture '+i);
   const fixture=settleEconomy(seededRestart({...full,current:campaign[0]}));
   const ms:number[]=[];
   reset();
   const store=new SaveStore(storage);
   store.write(fixture);
   const first=attempt(fixture);
   const route=solveHint(first.board,goalFor(fixture),activeKey(fixture));
   if(route.status!=='FOUND')throw Error('Missing first move');
   const after=moved(fixture,route.path[0]);
   for(let repeat=0;repeat<16;repeat++){
    // Keep the same writer and old records. Alternate a move and its undo
    // to exercise a real changed attempt and rotation of both durable slots.
    const next={...(repeat%2?fixture:after),revision:fixture.revision+repeat+1};
    await yieldFrame();
    const start=performance.now();store.write(settleEconomy(next));const elapsed=performance.now()-start;
    if(repeat)ms.push(elapsed);
   }
   const restored=new SaveStore(storage).load();
   const stars=totalStars(restored.state);
   if(restored.corrupt||restored.recovered||restored.state.revision!==fixture.revision+16||
      stars!==3*(i+1)||restored.state.wallet!.coins!==fixture.wallet!.coins)throw Error('Profile did not round-trip '+i);
   const sorted=[...ms].sort((a,b)=>a-b);
   const bytes=new Blob([storage.getItem('water-sort-v1')!]).size;
   if(i===499&&bytes>400000)throw Error('Campaign history did not compact');
   samples.push({completed:i+1,stars,bytes,ms,median:sorted[7],p90:sorted[13]});
  }
 }catch(e){errors.push(String(e));}finally{reset();}
 return {scope:'settleEconomy + SaveStore.write; alternating move/undo, no rendering or input latency',webview:navigator.userAgent,samples,errors};
}
