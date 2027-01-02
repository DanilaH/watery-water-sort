import {expect,test} from 'vitest';
import {moveFor,moves,sealedTube} from '../src/core/rules';
import {solve} from '../src/core/solver';
import {applyRecovery} from '../src/core/recovery';
import {findRecovery} from '../src/core/recoverySearch';
import {attempt,goalFor,levelFor,moved,undone,type Save} from '../src/core/session';
import {fieldGuide,hintGuidance} from '../src/game/fieldGuide';
import {guideAttempt as start} from './guide-fixtures';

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

test('stage two names a whole group when useful and goes quiet after the first group pour',()=>{
 const stage=start(2);
 expect(levelFor(stage).version).toBe(2);
 const lesson={text:'Два жёлтых слоя перельются вместе'};
 expect(fieldGuide(stage,null)).toEqual({...lesson,arrow:1});
 expect(fieldGuide(stage,1)).toEqual({text:'Нажми на пустую колбу',arrow:2});
 expect(fieldGuide(stage,0,1)).toEqual({text:'Колба полна. Перелей из неё один слой',arrow:2});
 expect(fieldGuide(stage,1,0)).toEqual({text:'Колба полна. Перелей из неё два слоя',arrow:2});
 expect(fieldGuide(stage,0)).toEqual({text:''});
 for(const to of [2,3]){
  const single=pour(stage,0,to);
  expect(fieldGuide(single,null)).toEqual({...lesson,arrow:1});
  expect(fieldGuide(single,1)).toEqual({text:'Нажми на тот же цвет под стрелкой',arrow:to});
  for(const previous of [0,to])expect(fieldGuide(single,1,previous)).toEqual({text:'Колба полна. Перелей из неё два слоя',arrow:to});
  const grouped=pour(single,1,to);
  expect(fieldGuide(grouped,null)).toEqual({text:''});
  expect(fieldGuide(grouped,to)).toEqual({text:''});
  const direct=pour(stage,1,to);
  expect(fieldGuide(direct,null)).toEqual({text:''});
  expect(solve(attempt(direct).board).status).toBe('FOUND');
 }
 expect(fieldGuide({...stage,completed:[levelFor(stage).id]},null)).toEqual({text:''});
 const old=start('water-002@1');
 expect(fieldGuide(old,null)).toEqual({text:''});
 const blues=pour(pour(old,0,2),1,0);
 expect(fieldGuide(blues,null)).toEqual({text:'Два голубых слоя перельются вместе',arrow:0});
 const target=fieldGuide(blues,0).arrow!;
 expect(moveFor(attempt(blues).board,0,target)?.amount).toBe(2);
});

test('undo, coloured receiver and first thaw are taught while they apply',()=>{
 const undo=start(3);
 expect(fieldGuide(undo,null)).toEqual({text:''});
 const one=moved(undo,levelFor(undo).witness[0]);
 expect(fieldGuide(one,null).text).toContain('Отмена');
 expect(fieldGuide(moved(one,levelFor(one).witness[1]),null)).toEqual({text:''});
 const large=start(4);
 expect(fieldGuide(large,null)).toEqual({text:'Собери голубой в большой колбе',arrow:3});
 expect(fieldGuide(large,3).arrow).toBe(0);
 expect(fieldGuide(large,1).arrow).toBeUndefined();
 const ice=start('water-029@1'),[first,second]=levelFor(ice).witness;
 const step=moved(ice,first),thawed=moved(step,second);
 for(const state of [ice,step,undone(thawed)])expect(fieldGuide(state,null).text).toBe('Собери жёлтый в одну колбу, и лёд растает');
 expect(fieldGuide(thawed,null)).toEqual({text:''});
});

test('the first hidden colour is explained on discovery, without naming or hiding it on undo',()=>{
 let s=start('water-035@3');
 const [first,second,third,fourth]=levelFor(s).witness;
 expect(fieldGuide(s,null).text).toContain('Цвет под «?»');
 for(const move of [first,second]){
  s=moved(s,move);
  expect(fieldGuide(s,null)).toEqual({text:''});
 }
 s=moved(s,third);
 expect(fieldGuide(s,null)).toEqual({text:'Отмена не спрячет открытые цвета'});
 expect(attempt(undone(s)).known).toEqual(attempt(s).known);
 expect(fieldGuide(undone(s),null)).toEqual({text:''});
 expect(fieldGuide(moved(s,fourth),null)).toEqual({text:''});
});

test('the first mini, inaccessible targets, regular restarts and previous completions',()=>{
 const mini=start(6);
 expect(fieldGuide(mini,null).text).toContain('два слоя');
 expect(fieldGuide(pour(mini,3,0),null).text).toContain('оставь маленькую колбу пустой');
 expect(fieldGuide(pour(pour(mini,3,0),2,3),null)).toEqual({text:''});
 expect(fieldGuide(pour(mini,3,0),0).text).toContain('некуда');
 const dual=start(8);
 expect(fieldGuide(dual,2).text).toContain('некуда');
 expect(fieldGuide(dual,4).text).toBe('');
 const s=start(1);
 expect(fieldGuide({...s,completed:[levelFor(s).id]},null).arrow).toBeUndefined();
 // Pouring back from the third tube into the second here would end the run.
 expect(fieldGuide(pour(start('water-005@3'),1,4),2,1)).toEqual({text:'Колба полна. Из неё можно лить'});
});

test('recovery describes only visible colours from the verified position',()=>{
 const oldFork=start('water-005@3');
 for(const [s,expected] of [
  [pour(start('water-005@4'),2,4),'открыть зелёный слой'],
  [pour(oldFork,0,4),'освободить два места'],
  [pour(pour(oldFork,1,4),2,1),'открыть голубой слой'],
  [pour(start(3),1,3),'собрать жёлтый'],
  [pour(start(15),0,5),'Перелей в колбу со стрелкой']
 ] as const){
  expect(solve(attempt(s).board).status).toBe('UNSOLVABLE');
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
