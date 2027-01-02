import {encodeSave,decodeSave} from './saveCodec';
import {settleEconomy} from '../core/economy';
import {campaignVersion,migrateCampaign} from '../core/campaign';
import {createWriteValidator,fresh,validSave,migrateBest,type Save} from '../core/session';

export interface StorageLike {getItem(k:string):string|null;setItem(k:string,v:string):void;}
const PRIMARY='water-sort-v1', BACKUP=PRIMARY+'-backup';
function future(value:unknown){
  if(!value||typeof value!=='object')return false;
  const s=value as {schema?:number;campaignVersion?:number;wallet?:{version?:number}};
  const newer=(n:unknown,max:number)=>typeof n==='number'&&Number.isInteger(n)&&n>max;
  return newer(s.schema,1)||newer(s.wallet?.version,1)||newer(s.campaignVersion,campaignVersion);
}
export class UncertainSave extends Error {}
export class NewerSave extends Error {}
type Baseline={compact?:string;primary:string|null;backup:string|null;bytes:string|null;revision:number};

// Pick one complete snapshot. Never combine moves, balances or receipt IDs across revisions.
// Settings in old saves can share a revision, so the primary wins ties.
function inspect(primary:string|null,backup:string|null,check=validSave){
  const a=decodeSave(primary),b=decodeSave(backup);
  if(future(a)||future(b))throw new NewerSave();
  const current=check(a)?a:undefined;
  // An older backup cannot win. Avoid replaying its full campaign on every launch.
  const revision=(b as Partial<Save>|null)?.revision;
  const recovered=(!current||typeof revision==='number'&&revision>current.revision)&&check(b);
  const state=recovered?b:current;
  const baseline:Baseline={primary,backup,bytes:recovered?backup:current?primary:null,revision:state?.revision??-1};
  // Repack a very large legacy primary before its first rotation. Two plain
  // copies can exceed the WebView quota even when the new save fits easily.
  if(current&&!recovered&&primary&&primary.length>1024*1024)baseline.compact=encodeSave(current);
  return {state,baseline,recovered,newerBackup:recovered&&!!current};
}

export class SaveStore {
  private readonly checkRecords=createWriteValidator();
  private last?:Baseline;
  private blocked?:Error;
  constructor(private source: StorageLike | (()=>StorageLike)) {}
  private get storage(){return typeof this.source==='function'?this.source():this.source;}
  load(): {state:Save; recovered:boolean; corrupt:boolean; unavailable:boolean;future?:boolean;newerBackup?:boolean} {
    const failure={state:fresh(),recovered:false,corrupt:false,unavailable:false};
    let slots;
    try{
      const storage=this.storage;
      // Load always verifies the complete history. Keep its proofs for the first move.
      slots=inspect(storage.getItem(PRIMARY),storage.getItem(BACKUP),
        (value:unknown):value is Save=>this.checkRecords(value,'load'));
    }catch(error){
      this.blocked=error instanceof NewerSave?error:new UncertainSave();
      return error instanceof NewerSave?{...failure,future:true}:{...failure,unavailable:true};
    }
    const {state,baseline,recovered}=slots;
    this.last=baseline;this.blocked=undefined;
    if(!state)return {...failure,corrupt:baseline.primary!==null||baseline.backup!==null};
    if(state.artVersion===undefined){state.artVersion=4;state.settings.light=false;}
    return {state:settleEconomy(migrateBest(migrateCampaign(state))),recovered,newerBackup:slots.newerBackup,corrupt:false,unavailable:false};
  }
  write(s:Save) {
    if(this.blocked)throw this.blocked;
    if(!this.checkRecords(s,'write'))throw new Error('Invalid save');
    const storage=this.storage,primary=storage.getItem(PRIMARY),backup=storage.getItem(BACKUP);
    // Only reuse validation for the exact bytes read or committed by this instance.
    const last=this.last;
    const head=last&&last.primary===primary&&last.backup===backup?last:inspect(primary,backup).baseline;
    if((last&&last.bytes!==head.bytes)||s.revision<head.revision)throw new UncertainSave();

    // Even a legacy snapshot passed directly to write must protect its new slots on rollback.
    const bytes=encodeSave(migrateCampaign(s));
    // Never rotate a stale or damaged primary over the only good recovery point.
    const previous=head.compact??head.bytes;
    if(previous!==null&&previous!==backup)storage.setItem(BACKUP,previous);
    try{storage.setItem(PRIMARY,bytes);}catch(error){
      let actual;try{actual=storage.getItem(PRIMARY);}catch{throw new UncertainSave();}
      if(actual!==bytes){if(actual===primary)throw error;throw new UncertainSave();}
    }
    this.last={primary:bytes,backup:head.bytes??backup,bytes,revision:s.revision};
  }
}
