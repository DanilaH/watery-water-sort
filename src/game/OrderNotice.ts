import {campaign,campaign64,stageNumber} from '../core/campaign';
import {levels,type Save} from '../core/session';

const seenKey='water-sort-order-notice-65';

/**
 * SaveStore can already have upgraded the profile on an earlier launch.
 * Look for a real inversion across the current frontier: an earlier puzzle
 * was reached in the old order but now appears after an unplayed one.
 * A replay inside the completed prefix is not such an inversion.
 */
export function crossedFrontier(s:Pick<Save,'current'|'completed'>){
 const done=new Set(s.completed);
 if(!done.size||done.size===campaign.length)return false;
 const gap=campaign.findIndex(i=>!done.has(levels[i].id));
 if(gap<0)return false;
 for(const index of campaign64){
  if(index===campaign[gap])break;
  if(stageNumber(index)>gap+1&&(index===s.current||done.has(levels[index].id)))return true;
 }
 return false;
}

/** Optional decoration. Never write a gameplay snapshot or require storage. */
export function showOrderNotice(s:Save,note:HTMLElement){
 if(!crossedFrontier(s))return;
 try{
  if(localStorage.getItem(seenKey)==='1')return;
  localStorage.setItem(seenKey,'1');
 }catch{/* Still explain this return if the optional preference cannot be saved. */}
 note.hidden=false;
 note.parentElement?.classList.add('order-explained');
}
export function hideOrderNotice(note:HTMLElement){
 if(note.hidden)return;
 note.hidden=true;
 note.parentElement?.classList.remove('order-explained');
}
