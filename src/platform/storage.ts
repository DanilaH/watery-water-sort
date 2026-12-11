import {settleEconomy} from '../core/economy';
import {migrateCampaign} from '../core/campaign';
import { fresh, validSave, migrateBest, type Save } from '../core/session';
export interface StorageLike {getItem(k:string):string|null;setItem(k:string,v:string):void;}
const PRIMARY='water-sort-v1', BACKUP=PRIMARY+'-backup';
// A parseable newer envelope belongs to another version of the game.
function future(raw:string|null){if(!raw)return false;try{const s=JSON.parse(raw);return Number.isInteger(s?.schema)&&s.schema>1;}catch{return false;}}
export class UncertainSave extends Error {}
export class NewerSave extends Error {}
export class SaveStore {
  constructor(private source: StorageLike | (()=>StorageLike)) {}
  private get storage(){return typeof this.source==='function'?this.source():this.source;}
  load(): {state:Save; recovered:boolean; corrupt:boolean; unavailable:boolean;future?:boolean} {
    let hadData=false,unreadable=false;
    for(const key of [PRIMARY,BACKUP]) {
      let raw:string|null;
      try{raw=this.storage.getItem(key);}catch{unreadable=true;continue;}
      if(future(raw))return {state:fresh(),recovered:false,corrupt:false,unavailable:unreadable,future:true};
      if(raw===null)continue;hadData=true;
      try {const state:unknown=JSON.parse(raw);if(validSave(state)){
        // Enter the new art direction once; subsequent explicit theme choices survive.
        if(state.artVersion===undefined){state.artVersion=4;state.settings.light=false;}
        return {state:settleEconomy(migrateBest(migrateCampaign(state))),recovered:!unreadable&&key===BACKUP,corrupt:false,unavailable:unreadable};
      }}catch{/* Try backup, never accept an invalid snapshot. */}
    }
    return {state:fresh(),recovered:false,corrupt:!unreadable&&hadData,unavailable:unreadable};
  }
  write(s:Save) {
    if(!validSave(s))throw new Error('Invalid save');
    const previous=this.storage.getItem(PRIMARY);
    if(future(previous)||future(this.storage.getItem(BACKUP)))throw new NewerSave('Newer save format');
    if(previous){try {if(validSave(JSON.parse(previous)))this.storage.setItem(BACKUP,previous);}catch(e){if(e instanceof SyntaxError){}else throw e;}}
    // localStorage setItem is atomic. Publish only after it succeeds.
    const bytes=JSON.stringify(s);
    try{this.storage.setItem(PRIMARY,bytes);}catch(error){
      // Most failures are atomic. A bridge/storage wrapper can also throw after
      // publishing; in that case the effect already belongs to the player.
      let actual;try{actual=this.storage.getItem(PRIMARY);}catch{throw new UncertainSave();}
      if(actual===bytes)return;
      if(actual!==previous)throw new UncertainSave();
      throw error;
    }
  }
}
