import {expect,test} from 'vitest';
import {visibleHint} from './fixtures/visibleHint61';
import {campaign} from '../src/core/campaign';
import {hasUnknown} from '../src/core/knowledge';
import {findRecovery} from '../src/core/recoverySearch';
import {applyRecovery} from '../src/core/recovery';
import {attempt,fresh,goalFor,knowledgeFor,moved,seededRestart,validSave} from '../src/core/session';
import {solve} from '../src/core/solver';

test('every former hidden-colour dead end has a verified free way back',()=>{
 const first:number[]=[],all:number[]=[];
 for(const [index,current] of campaign.entries()){
  let s=seededRestart({...fresh(),current});
  const seen=new Set<string>();
  for(let n=0;n<45&&hasUnknown(knowledgeFor(s));n++){
   const key=JSON.stringify(attempt(s).board);
   if(seen.has(key))break;
   seen.add(key);
   const m=visibleHint(attempt(s).board,knowledgeFor(s)!,goalFor(s));
   if(!m)break;
   s=moved(s,m);
   const result=solve(attempt(s).board,400000,1250,goalFor(s));
   expect(result.status).not.toBe('UNKNOWN');
   if(result.status!=='UNSOLVABLE')continue;
   if(!n)first.push(index+1);
   all.push(index+1);
   const plan=findRecovery(s);
   expect(plan).toBeTruthy();
   const recovered=applyRecovery(s,plan!)!;
   expect(validSave(recovered)).toBe(true);
   expect(recovered.wallet).toEqual(s.wallet);
   expect(attempt(recovered).known).toEqual(attempt(s).known);
   break;
  }
 }
 expect(first).toEqual([15,20,44,62,70,80,82]);
 expect(all).toHaveLength(24);
},30000);
