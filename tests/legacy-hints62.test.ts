import {expect,test} from 'vitest';
import {visibleHint} from './fixtures/visibleHint61';
import {guideAttempt} from './guide-fixtures';
import {campaign64} from '../src/core/campaign';
import {hasUnknown} from '../src/core/knowledge';
import {findRecovery} from '../src/core/recoverySearch';
import {applyRecovery} from '../src/core/recovery';
import {attempt,fresh,goalFor,knowledgeFor,moved,seededRestart,validSave} from '../src/core/session';
import {solve} from '../src/core/solver';

test('every former hidden-colour dead end has a verified free way back',()=>{
 const first:number[]=[],all:number[]=[];
 for(const [index,current] of campaign64.entries()){
  // Reproduce the old 0.64 order and the original hidden board, including
  // its bad visible-only recommendation, even after the 0.65 revision.
  let s=seededRestart(current===81?guideAttempt('water-082@1'):{...fresh(),current});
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
 expect(first.filter(x=>x<=100)).toEqual([15,20,44,62,70,80,82]);
 expect(first).toEqual([15, 20, 44, 62, 70, 80, 82, 103, 107, 120, 122, 164, 172, 174, 190, 233, 238, 252, 277, 281, 299, 307, 312, 330, 380, 393, 492]);
 expect(all.filter(x=>x<=100)).toHaveLength(24);
 expect(all).toEqual([15, 20, 24, 29, 32, 44, 48, 50, 54, 56, 62, 66, 68, 70, 72, 78, 80, 82, 86, 88, 90, 96, 98, 100, 103, 107, 120, 122, 164, 172, 174, 190, 233, 238, 252, 277, 281, 299, 307, 308, 312, 330, 353, 359, 379, 380, 393, 410, 425, 473, 490, 492]);
},30000);
