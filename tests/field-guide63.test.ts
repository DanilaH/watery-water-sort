import {expect,test} from 'vitest';
import {campaign} from '../src/core/campaign';
import {moveFor,moves,sealedTube} from '../src/core/rules';
import {applyRecovery} from '../src/core/recovery';
import {findRecovery} from '../src/core/recoverySearch';
import {attempt,enterLevel,fresh,goalFor,levelFor,moved,undone,type Save} from '../src/core/session';
import {fieldGuide,hintGuidance} from '../src/game/fieldGuide';

const start=(stage:number)=>enterLevel(fresh(),campaign[stage-1]);
const pour=(s:Save,from:number,to:number)=>moved(s,moveFor(attempt(s).board,from,to,goalFor(s))!);

test('all four legal openings teach the first cork without consuming a hint',()=>{
 const s=start(1),openings=moves(attempt(s).board);
 expect(openings).toHaveLength(4);
 for(const m of openings){
  expect(fieldGuide(s,m.from).text).toContain('пустую');
  const next=moved(s,m),before=structuredClone(next);
  const source=fieldGuide(next,null).arrow!;
  const target=fieldGuide(next,source).arrow!;
  expect(source).toBe(1-m.from);
  expect(target).toBe(m.from);
  expect(fieldGuide(next,target)).toMatchObject({arrow:source,text:expect.stringContaining('полную')});
  expect(fieldGuide(next,source,target)).toMatchObject({arrow:target,text:expect.stringContaining('из неё')});
  const cork=pour(next,source,target);
  expect(sealedTube(attempt(cork).board,target)).toBe(true);
  expect(fieldGuide(cork,null).arrow).toBeUndefined();
  expect(fieldGuide(undone(cork),null).arrow).toBe(source);
  expect(cork.wallet).toEqual(s.wallet);
  expect(next).toEqual(before);
 }
});

test('the first mini, inaccessible targets, regular restarts and previous completions',()=>{
 const mini=start(6);
 expect(fieldGuide(mini,null).text).toContain('два слоя');
 expect(fieldGuide(pour(mini,3,0),null).text).toContain('оставь маленькую колбу пустой');
 expect(fieldGuide(pour(mini,3,0),0).text).toContain('некуда');
 const dual=start(8);
 expect(fieldGuide(dual,2).text).toContain('некуда');
 expect(fieldGuide(dual,4).text).toBe('');
 const s=start(1);
 expect(fieldGuide({...s,completed:[levelFor(s).id]},null).arrow).toBeUndefined();
 // Pouring back from the third tube into the second here would end the run.
 expect(fieldGuide(pour(start(9),1,4),2,1)).toEqual({text:'Колба полна. Из неё можно лить'});
});

test('recovery describes only visible colours from the verified position',()=>{
 const stage9=start(9);
 for(const [s,expected] of [
  [pour(stage9,0,4),'освободить два места'],
  [pour(pour(stage9,1,4),2,1),'открыть голубой слой'],
  [pour(start(3),1,3),'собрать жёлтый'],
  [pour(start(15),0,5),'Перелей в колбу со стрелкой']
 ] as const){
  const plan=findRecovery(s)!;
  const restored=applyRecovery(s,plan)!;
  expect(hintGuidance(restored,plan.path[0],true)).toContain(expected);
 }
});

test('following the arrows from any reachable unsealed position leads to a first cork',()=>{
 const initial=start(1),seen=new Map([[JSON.stringify(attempt(initial).board),initial]]);
 const sealed=(s:Save)=>attempt(s).board.some((_,i)=>sealedTube(attempt(s).board,i));
 for(const s of seen.values()){
  if(sealed(s))continue;
  const board=attempt(s).board;
  for(const move of moves(board)){
   const next=moved(s,move),key=JSON.stringify(attempt(next).board);
   if(!seen.has(key))seen.set(key,next);
  }
  for(const source of [null,...board.flatMap((tube,i)=>tube.length?[i]:[])]){
   let state=s,selected:number|null=source;
   for(let tick=0;tick<8&&!sealed(state);tick++){
    const {arrow}=fieldGuide(state,selected);
    if(arrow==null||arrow===selected)throw Error('Missing or self-referencing arrow');
    const move=selected===null?null:moveFor(attempt(state).board,selected,arrow);
    if(move){state=moved(state,move);selected=null;}
    else selected=arrow;
   }
   expect(sealed(state)).toBe(true);
  }
 }
});
