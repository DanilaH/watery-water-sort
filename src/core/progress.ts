import {scoreMoves} from './assist';
import {levels,versionsOf,type Save} from './session';
import {stars} from './ratings';
/** Highest earned stars survive content revisions, without comparing unlike move counts. */
export function earnedStars(save:Save,index:number,completed?:ReadonlySet<string>){
 const id=levels[index].id;let earned=(completed?completed.has(id):save.completed.includes(id))?1:0;
 for(const l of versionsOf(id)){const key=`${l.id}@${l.version}`,best=save.best?.[key];if(best)earned=Math.max(earned,stars(key,scoreMoves(best)));}
 return earned;
}
export const totalStars=(save:Save)=>{const completed=new Set(save.completed);return levels.reduce((total,_,index)=>total+earnedStars(save,index,completed),0);};
