import {campaign} from '../src/core/campaign';
import {enterLevel,fresh,levelByKey,levels,replay} from '../src/core/session';

/** Exercise a specific archived board even if the campaign moves or replaces it. */
export function guideAttempt(stage:number|string){
 if(typeof stage==='number')return enterLevel(fresh(),campaign[stage-1]);
 const level=levelByKey(stage)!;
 const s=fresh();
 s.current=levels.findIndex(l=>l.id===level.id);
 s.attempts[stage]=replay(level,[],false);
 return s;
}
