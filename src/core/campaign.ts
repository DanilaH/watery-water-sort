import {extensions} from './extension';
import original from './levels.json' with {type:'json'};
import legacyIds from './campaign.json' with {type:'json'};
import order from './campaign65.json' with {type:'json'};
import type {Save} from './session';

// Older clients must not write over attempts on new board revisions.
export const campaignVersion=3;
const data=[...original,...extensions];
const indexById=new Map(data.map((level,i)=>[level.id,i]));
const indices=(ids:string[])=>ids.map(id=>indexById.get(id)??-1);
const campaign1=indices(legacyIds);
export const campaign64=[...campaign1,...extensions.map((_,i)=>original.length+i)];
[campaign64[100],campaign64[104]]=[campaign64[104],campaign64[100]];
/** Content indices remain stable save identities. Only the presentation order changes. */
export const campaign=indices(order);
if(campaign.length!==data.length||new Set(campaign).size!==data.length||campaign.some(i=>i<0))throw Error('Campaign must contain each puzzle exactly once');
const ranks=new Map(campaign.map((index,rank)=>[index,rank]));
export const stageNumber=(index:number)=>{const rank=ranks.get(index);if(rank===undefined)throw Error('Unknown puzzle');return rank+1;};
export const nextLevel=(index:number)=>campaign[stageNumber(index)];
export function available(s:Pick<Save,'current'|'completed'|'attempts'|'unlocked'>,index:number){
 const rank=stageNumber(index)-1,l=data[index],previous=data[campaign[rank-1]];
 return rank===0||index===s.current||s.completed.includes(l.id)||!!s.unlocked?.includes(l.id)||
  !!previous&&s.completed.includes(previous.id)||Object.keys(s.attempts).some(key=>key.startsWith(l.id+'@'));
}
/** Preserve every old frontier by ID. Do not copy entire campaigns into the save. */
export function migrateCampaign(s:Save):Save{
 if(s.campaignVersion===campaignVersion)return s;
 const completed=new Set(s.completed),unlocked=new Set(s.unlocked);
 if(s.campaignVersion===undefined){
  for(const [i,l] of original.entries())if(i===0||i===s.current||completed.has(l.id)||completed.has(original[i-1].id))unlocked.add(l.id);
 }else{
  const previous=s.campaignVersion===1?campaign1:campaign64;
  for(let rank=1;rank<previous.length;rank++){
   const next=previous[rank],id=data[next].id;
   if(completed.has(id)||!completed.has(data[previous[rank-1]].id))continue;
   const predecessor=campaign[stageNumber(next)-2];
   if(predecessor!==undefined&&!completed.has(data[predecessor].id))unlocked.add(id);
  }
 }
 return {...s,campaignVersion,...(unlocked.size?{unlocked:[...unlocked]}:{})};
}
/** A returning player can have holes on either side of the just-finished puzzle. */
export function continuation(s:Pick<Save,'completed'>){
 const completed=new Set(s.completed);
 return campaign.find(index=>!completed.has(data[index].id));
}
