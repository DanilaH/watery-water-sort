import {settleEconomy} from '../core/economy';
import {migrateCampaign} from '../core/campaign';
import {fresh,validSave,migrateBest,type Save} from '../core/session';

export interface StorageLike {getItem(k:string):string|null;setItem(k:string,v:string):void;}
const PRIMARY='water-sort-v1', BACKUP=PRIMARY+'-backup';
function decode(raw:string|null):unknown {
  try{return raw===null?null:JSON.parse(raw);}catch{return null;}
}
function future(value:unknown){
  if(!value||typeof value!=='object')return false;
  const s=value as {schema?:number;campaignVersion?:number;wallet?:{version?:number}};
  return [s.schema,s.campaignVersion,s.wallet?.version].some(n=>typeof n==='number'&&Number.isInteger(n)&&n>1);
}
export class UncertainSave extends Error {}
export class NewerSave extends Error {}
export class SaveStore {
  // Only exact bytes known to have passed validation, never a revision-only cache.
  private readonly replayCache={attempts:new Map<string,string>(),best:new Map<string,string>()};
  private lastPrimary:string|null=null;
  private lastBackup:string|null=null;
  constructor(private source: StorageLike | (()=>StorageLike)) {}
  private get storage(){return typeof this.source==='function'?this.source():this.source;}
  load(): {state:Save; recovered:boolean; corrupt:boolean; unavailable:boolean;future?:boolean} {
    const failure={state:fresh(),recovered:false,corrupt:false,unavailable:false};
    let raw,backup;
    try{raw=this.storage.getItem(PRIMARY);backup=this.storage.getItem(BACKUP);}catch{return {...failure,unavailable:true};}
    const slots=[decode(raw),decode(backup)];
    if(slots.some(future))return {...failure,future:true};
    for(const [index,state] of slots.entries()){
      if(!validSave(state,this.replayCache))continue;
      if(index===0)this.lastPrimary=raw;
      if(state.artVersion===undefined){state.artVersion=4;state.settings.light=false;}
      return {state:settleEconomy(migrateBest(migrateCampaign(state))),recovered:index===1,corrupt:false,unavailable:false};
    }
    return {...failure,corrupt:raw!==null||backup!==null};
  }
  write(s:Save) {
    const bytes=JSON.stringify(s);if(!validSave(decode(bytes),this.replayCache))throw new Error('Invalid save');
    const storage=this.storage,previous=storage.getItem(PRIMARY),backup=storage.getItem(BACKUP);
    const known=previous!==null&&previous===this.lastPrimary;
    const old=known?null:decode(previous);
    if(future(old)||(backup!==this.lastBackup&&future(decode(backup))))throw new NewerSave();
    if(previous!==null&&(known||validSave(old,this.replayCache))){
      storage.setItem(BACKUP,previous);this.lastBackup=previous;
    }
    try{storage.setItem(PRIMARY,bytes);}catch(error){
      let actual;try{actual=storage.getItem(PRIMARY);}catch{throw new UncertainSave();}
      if(actual!==bytes){if(actual===previous)throw error;throw new UncertainSave();}
    }
    this.lastPrimary=bytes;
  }
}
