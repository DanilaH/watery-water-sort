import {extensions} from './extension';
import original from './levels.json' with {type:'json'};
import ids from './campaign.json' with {type:'json'};
import type {Save} from './session';
// A 100-level client must refuse to write over a 500-level profile.
export const campaignVersion=2;
/** Content indices remain stable save identities. Only this presentation order changes. */
const data=[...original,...extensions];
export const campaign=[...ids.map(id=>original.findIndex(l=>l.id===id)),...extensions.map((_,i)=>original.length+i)];
// Keep the historical IDs. Start the second hundred with the flexible
// hold puzzle before introducing the single safe opening at stage 105.
[campaign[100],campaign[104]]=[campaign[104],campaign[100]];
if(campaign.length!==data.length||new Set(campaign).size!==data.length||campaign.some(i=>i<0))throw Error('Campaign must contain each puzzle exactly once');
const ranks=new Map(campaign.map((index,rank)=>[index,rank]));
export const stageNumber=(index:number)=>{const rank=ranks.get(index);if(rank===undefined)throw Error('Unknown puzzle');return rank+1;};
export const nextLevel=(index:number)=>campaign[stageNumber(index)];
export function available(s:Pick<Save,'current'|'completed'|'attempts'|'unlocked'>,index:number){
 const rank=stageNumber(index)-1,l=data[index],previous=data[campaign[rank-1]];
 return rank===0||index===s.current||s.completed.includes(l.id)||!!s.attempts[`${l.id}@${l.version}`]||!!s.unlocked?.includes(l.id)||!!previous&&s.completed.includes(previous.id);
}
/** Preserve the old frontier, in-progress puzzle and records without awarding completion. */
export function migrateCampaign(s:Save):Save{
 if(s.campaignVersion===campaignVersion)return s;
 // Version 1 already uses the reordered campaign. Recomputing its frontier
 // in content order would unlock unrelated puzzles on update.
 if(s.campaignVersion===1)return {...s,campaignVersion};
 const completed=new Set(s.completed);
 const unlocked=original.filter((l,i)=>i===0||i===s.current||completed.has(l.id)||completed.has(original[i-1].id)).map(l=>l.id);
 return {...s,campaignVersion,unlocked};
}
/** Old saves can resume late in the new order. Fill earlier gaps after that attempt. */
export function continuation(s:Pick<Save,'current'|'completed'>){
 const rank=stageNumber(s.current)-1,completed=new Set(s.completed);
 for(let i=0;i<rank;i++)if(!completed.has(data[campaign[i]].id))return campaign[i];
 return nextLevel(s.current);
}
