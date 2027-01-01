import {expect,test} from 'vitest';
import {campaign} from '../src/core/campaign';
import {adviceKey,hasHintCredit,ownHint} from '../src/core/economy';
import {solveHint} from '../src/core/hintSolver';
import {moveFor,moves,type Move} from '../src/core/rules';
import {activeKey,attempt,enterLevel,expanded,fresh,goalFor,moved,seededRestart,undone,validSave,type Save} from '../src/core/session';
import {solve} from '../src/core/solver';
import {SaveStore} from '../src/platform/storage';

const stage=(number:number)=>enterLevel(fresh(),campaign[number-1]);
function reload(s:Save){
 const rows=new Map<string,string>();
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem:(k:string,v:string)=>rows.set(k,v)};
 new SaveStore(storage).write(s);
 const read=new SaveStore(storage).load();
 expect(read.corrupt||read.unavailable||read.recovered).toBe(false);
 return read.state;
}
function path(s:Save){
 const result=solveHint(attempt(s).board,goalFor(s),activeKey(s));
 if(result.status!=='FOUND')throw Error('Missing fixture solution');
 return result.path;
}
const show=(s:Save,m:Move)=>ownHint(s,adviceKey(s),m)!;

// Simulate the actual 0.60 / 0.61 record, independent of the current charger.
function oldAdvice(s:Save){
 const a=attempt(s);
 const unsafe=moveFor(a.board,0,5,goalFor(s))!;
 const key=JSON.stringify([activeKey(s),a.board,!!a.thawed,a.known??[]]);
 s.wallet!.hintAdvice={key,move:unsafe};
 s.wallet!.hints--;
 s.revision++;
 return unsafe;
}

for(const number of [15,20]){
 test('stage '+number+' replaces a paid 0.61 dead-end hint after reveal, Undo and reload at zero stock',()=>{
  const s=stage(number);s.wallet!.hints=1;
  const unsafe=oldAdvice(s);
  const dead=moved(s,unsafe);
  expect(solve(attempt(dead).board,35000,1000,goalFor(dead)).status).toBe('UNSOLVABLE');
  const back=reload(undone(dead));
  expect(attempt(back).board).toEqual(attempt(s).board);
  expect(attempt(back).known).toEqual([1]);
  expect(hasHintCredit(back)).toBe(true);
  const safe=path(back)[0];
  expect(safe).not.toEqual(unsafe);
  const next=show(back,safe);
  expect(next.wallet!.hints).toBe(0);
  expect(next.wallet!.hintAdvice!.move).toEqual(safe);
  expect(back.wallet!.hintAdvice!.move).toEqual(unsafe);
  const restored=reload(next);
  expect(hasHintCredit(restored)).toBe(true);
  expect(show(restored,safe)).toBe(restored);
  expect(hasHintCredit(moved(restored,safe))).toBe(false);
 });

 test('stage '+number+' manual reveal, returning from a different level and restarting preserve paid positions',()=>{
  const s=stage(number),safe=path(s)[0];
  const paid=show(s,safe);
  const manual=moveFor(attempt(s).board,0,5,goalFor(s))!;
  const back=undone(moved(paid,manual));
  expect(adviceKey(back)).toBe(adviceKey(paid));
  expect(show(back,safe).wallet!.hints).toBe(2);
  const second=enterLevel(back,campaign[2]);
  expect(hasHintCredit(second)).toBe(false);
  const returned=enterLevel(reload(show(second,path(second)[0])),s.current);
  expect(show(returned,safe).wallet!.hints).toBe(1);
  const restart=seededRestart(returned);
  expect(attempt(restart).startedAtRevision).not.toBe(attempt(s).startedAtRevision);
  expect(show(restart,safe).wallet!.hints).toBe(1);
  expect(hasHintCredit(expanded(restart))).toBe(false);
 });
}

test('multiple paid hints survive multiple Undo steps, without charging again or unlocking another board',()=>{
 let s=stage(20);
 const route=path(s);
 for(const m of route.slice(0,3))s=moved(show(s,m),m);
 expect(s.wallet!.hints).toBe(0);
 expect(ownHint(s,adviceKey(s),route[3])).toBeUndefined();
 for(const m of route.slice(0,3).reverse()){
  s=reload(undone(s));expect(hasHintCredit(s)).toBe(true);
  s=show(s,m);
  expect(s.wallet).toMatchObject({hints:0,coins:0,shuffles:3,tubes:3});
 }
 expect(s.wallet!.hintCredits![activeKey(s)]).toHaveLength(3);
});

test('legacy credit survives a new hint elsewhere, but a missing or malformed legacy record grants nothing',()=>{
 const s=stage(15);
 oldAdvice(s);
 const other=enterLevel(s,campaign[19]);
 expect(hasHintCredit(other)).toBe(false);
 const back=enterLevel(reload(show(other,path(other)[0])),s.current);
 expect(hasHintCredit(back)).toBe(true);
 expect(show(back,path(back)[0]).wallet!.hints).toBe(1);
 s.wallet!.hintAdvice!.key='[';
 expect(hasHintCredit(s)).toBe(false);
 delete s.wallet!.hintAdvice;
 expect(hasHintCredit(s)).toBe(false);
 expect(show(s,path(s)[0]).wallet!.hints).toBe(1);
});

test('a free recovery hint is repeatable with an empty inventory but only at the restored position',()=>{
 const s=stage(20),route=path(s);
 s.wallet!.hints=0;
 const restored=ownHint(s,adviceKey(s),route[0],true)!;
 expect(restored.wallet!.hints).toBe(0);
 expect(hasHintCredit(restored)).toBe(true);
 expect(hasHintCredit(s)).toBe(false);
 const next=moved(restored,route[0]);
 expect(ownHint(next,adviceKey(next),route[1])).toBeUndefined();
 const back=reload(undone(next));
 expect(hasHintCredit(back)).toBe(true);
 expect(show(back,route[0]).wallet!.hints).toBe(0);
 const easy=stage(1);
 expect(ownHint(easy,adviceKey(easy),path(easy)[0],true)!.wallet!.hintCredits).toBeUndefined();
});

test('only the 64 most recent paid positions of a layout are kept and invalid ledgers are rejected',()=>{
 const initial=expanded(stage(15));
 initial.wallet!.hints=100;
 const seen=new Set<string>(),pending=[initial];
 let latest=initial;
 while(pending.length&&seen.size<65){
  const node=pending.shift()!,key=adviceKey(node);
  if(seen.has(key))continue;
  const options=moves(attempt(node).board,goalFor(node));
  if(!options.length)continue;
  seen.add(key);
  latest=show({...node,wallet:latest.wallet},options[0]);
  for(const m of options)pending.push(moved(node,m));
 }
 expect(seen.size).toBe(65);
 const keys=latest.wallet!.hintCredits![activeKey(latest)];
 expect(keys).toHaveLength(64);
 expect(hasHintCredit(latest)).toBe(true);
 expect(hasHintCredit({...initial,wallet:latest.wallet})).toBe(false);
 expect(validSave(latest)).toBe(true);
 keys[0]=keys[1];
 expect(validSave(latest)).toBe(false);
 keys[0]='invalid';
 expect(validSave(latest)).toBe(false);
});

test('a failed save installs neither a new debit nor its free replay credit',()=>{
 const s=stage(15),solution=path(s),rows=new Map<string,string>();
 let fail=false;
 const store=new SaveStore({getItem:k=>rows.get(k)??null,setItem:(k,v)=>{
  if(fail&&k==='water-sort-v1')throw Error('Disk full');
  rows.set(k,v);
 }});
 store.write(s);
 const candidate=show(s,solution[0]);
 fail=true;
 expect(()=>store.write(candidate)).toThrow('Disk full');
 const restored=store.load().state;
 expect(restored.wallet!.hints).toBe(3);
 expect(hasHintCredit(restored)).toBe(false);
 fail=false;
 store.write(show(restored,solution[0]));
 const charged=store.load().state;
 expect(charged.wallet!.hints).toBe(2);
 expect(hasHintCredit(charged)).toBe(true);
});

test('a layout change or different ice state cannot reuse a credit from a different puzzle',()=>{
 const s=stage(15),paid=show(s,path(s)[0]),id=activeKey(s);
 const keys=paid.wallet!.hintCredits![id];
 // A distinct version can have a visually identical board.
 paid.wallet!.hintCredits={'water-036@2':keys};
 expect(hasHintCredit(paid)).toBe(false);
 const frozen=stage(11);
 const once=show(frozen,path(frozen)[0]);
 const before=adviceKey(once);
 attempt(once).thawed=true;
 expect(adviceKey(once)).not.toBe(before);
 expect(hasHintCredit(once)).toBe(false);
 expect(ownHint(once,before,path(frozen)[0])).toBeUndefined();
});
