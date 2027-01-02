import {campaignVersion} from '../core/campaign';
import type {Move} from '../core/rules';
import type {Save} from '../core/session';

// Only disk snapshots use this representation. A reader from before this
// codec sees a future schema in either slot and refuses to overwrite it.
const FORMAT='water-moves-16-v1';
const fits=(n:number)=>Number.isInteger(n)&&n>=0&&n<=15;
function pack(m:Move){
 // Keep an extended move verbatim if a future rule adds metadata or vessels.
 if(!fits(m.from)||!fits(m.to)||!fits(m.amount)||!fits(m.color)||Object.keys(m).length!==4)return m;
 return m.from|(m.to<<4)|(m.amount<<8)|(m.color<<12);
}
function unpack(code:number|Move):Move {
 if(typeof code!=='number')return code;
 if(!Number.isInteger(code)||code<0||code>65535)throw Error('Invalid packed move');
 return {from:code&15,to:(code>>4)&15,amount:(code>>8)&15,color:code>>12};
}
function packed(records:Save['best']){
 if(!records)return;
 const out:Record<string,unknown>={};
 for(const [key,r] of Object.entries(records))out[key]={...r,history:r.history.map(pack)};
 return out;
}
export function encodeSave(s:Save):string {
 // Keep small saves readable. Count moves rather than completed levels so
 // unusually long unfinished games also benefit.
 let count=0;
 for(const records of [s.attempts,s.best])if(records)
  for(const key in records)count+=records[key].history.length;
 if(count<2048)return JSON.stringify(s);
 return JSON.stringify({...s,schema:2,moveFormat:FORMAT,attempts:packed(s.attempts),best:packed(s.best)});
}
export function decodeSave(raw:string|null):unknown {
 if(raw===null)return null;
 try{
  const s=JSON.parse(raw);
  if(s?.schema!==2||s.moveFormat!==FORMAT)return s;
  // Preserve forward-version checks even if a newer file uses different records.
  if(s.campaignVersion>campaignVersion||s.wallet?.version>1)return s;
  for(const records of [s.attempts,s.best])if(records)
   for(const entry of Object.values(records) as {history:(number|Move)[]}[])entry.history=entry.history.map(unpack);
  delete s.moveFormat;
  s.schema=1;
  return s; // The caller still verifies every board, record and replay.
 }catch{return null;}
}
