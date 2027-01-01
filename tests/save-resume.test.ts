import {test,expect} from 'vitest';
import {activeKey,attempt,enterLevel,fresh,levels,levelKey,moved,replay,undone,validSave,type Save,type Level} from '../src/core/session';
import legacy from '../src/core/levels-v1.json';
import {continuation} from '../src/core/campaign';
import {reconcileReceipt} from '../src/core/receipt';
import {settleEconomy} from '../src/core/economy';
import {SaveStore,UncertainSave} from '../src/platform/storage';

const primary='water-sort-v1',backup=primary+'-backup';
function fixture(){
 const rows=new Map<string,string>();
 const storage={getItem:(k:string)=>rows.get(k)??null,setItem:(k:string,v:string)=>{rows.set(k,v);}};
 return {rows,storage,store:new SaveStore(storage)};
}

test('Next preserves a historical destination including its extra tube, Undo and score path',()=>{
 const old=legacy[2] as Level,key=old.id+'@'+old.version;
 expect(key).not.toBe(levelKey(2));
 let s=fresh();
 s.attempts[key]=replay(old,old.witness.slice(0,2),true);
 for(const i of [0,1]){
  s=enterLevel(s,i);
  for(const move of levels[i].witness)s=moved(s,move);
 }
 const before=settleEconomy(s);
 const next=enterLevel(before,continuation(before)!);
 expect(activeKey(next)).toBe(key);
 expect(attempt(next)).toEqual(before.attempts[key]);
 expect(attempt(undone(next)).board).toEqual(replay(old,old.witness.slice(0,1),true).board);
 expect(next.revision).toBeGreaterThan(before.revision);
 expect(next.wallet).toEqual(before.wallet);
 let solved=next;
 for(const move of old.witness.slice(2))solved=moved(solved,move);
 expect(solved.best?.[key]?.history).toEqual(old.witness);
 const replayed=enterLevel(solved,2);
 expect(activeKey(replayed)).toBe(levelKey(2));
 expect(replayed.best?.[key]).toEqual(solved.best?.[key]);
 expect(validSave(replayed)).toBe(true);
});

test('a newer backup survives a failed primary write without losing a receipt or merging snapshots',()=>{
 const {rows,store,storage}=fixture();
 const older=fresh(),newer=reconcileReceipt(older,{level:'coins:save',token:'receipt'})!.state;
 older.wallet!.coins=700;
 rows.set(primary,JSON.stringify(older));rows.set(backup,JSON.stringify(newer));
 const bytes=[...rows];
 const result=store.load();
 expect(result.recovered).toBe(true);
 expect(result.state).toEqual(newer);
 expect([...rows]).toEqual(bytes);
 const next=moved(result.state,levels[0].witness[0]);
 const write=storage.setItem;
 storage.setItem=(key,value)=>{if(key===primary)throw Error('quota');write(key,value);};
 expect(()=>store.write(next)).toThrow('quota');
 expect([...rows]).toEqual(bytes);
 expect(new SaveStore(storage).load().state).toEqual(newer);
 storage.setItem=write;
 store.write(next);
 expect(rows.get(backup)).toBe(JSON.stringify(newer));
 expect(new SaveStore(storage).load().state).toEqual(next);
 expect(reconcileReceipt(next,{level:'coins:save',token:'receipt'})!.state).toBe(next);
});

test('equal revisions retain primary settings, and an invalid higher revision cannot displace it',()=>{
 const {rows,store}=fixture();
 const saved=fresh();
 saved.settings.sound=false;
 rows.set(primary,JSON.stringify(saved));
 rows.set(backup,JSON.stringify(fresh()));
 expect(store.load().state).toEqual(saved);
 rows.set(backup,JSON.stringify({...fresh(),revision:100,attempts:[]}));
 expect(store.load().state).toEqual(saved);
 expect(validSave({...saved,attempts:[]})).toBe(false);
});

for(const key of [primary,backup])test('a concurrent update in '+key+' requires a reload before a late write',()=>{
 const {rows,store}=fixture();
 store.write(fresh());
 const stale=store.load().state;
 const earned=reconcileReceipt(stale,{level:'coins:other',token:'earned'})!.state;
 rows.set(key,JSON.stringify(earned));
 const bytes=[...rows];
 expect(()=>store.write(moved(stale,levels[0].witness[0]))).toThrow(UncertainSave);
 expect([...rows]).toEqual(bytes);
 const reloaded=store.load().state;
 expect(reloaded).toEqual(earned);
 expect(()=>store.write(stale)).toThrow(UncertainSave);
 expect([...rows]).toEqual(bytes);
 store.write(moved(reloaded,levels[0].witness[0]));
 expect(store.load().state.wallet).toEqual(earned.wallet);
});

test('a failed backup read never authorizes a write from empty defaults',()=>{
 const {rows,store,storage}=fixture();
 const s=moved(fresh(),levels[0].witness[0]);
 rows.set(backup,JSON.stringify(s));
 const read=storage.getItem;
 storage.getItem=k=>{if(k===backup)throw Error('blocked');return read(k);};
 expect(store.load().unavailable).toBe(true);
 storage.getItem=read;
 expect(()=>store.write(fresh())).toThrow(UncertainSave);
 expect(rows.has(primary)).toBe(false);
 expect(store.load().state).toEqual(s);
});

test('validated history reuse never trusts a revision, a changed entry or an invalid prior write',()=>{
 const {rows,store}=fixture();
 const completed=settleEconomy(levels[0].witness.reduce((s,m)=>moved(s,m),fresh()));
 const key=levelKey(0);
 const next=enterLevel(completed,1);
 store.write(next);
 const saved=rows.get(primary);
 for(const corrupt of [
  (s:Save)=>{s.attempts[key].history[0].from=99;},
  (s:Save)=>{s.attempts[key].board[0].push(42);},
  (s:Save)=>{s.best![key].history.pop();},
  (s:Save)=>{s.wallet!.coins=-1;},
  (s:Save)=>{s.wallet!.receipts=['same','same'];},
 ]){
  const broken=structuredClone(next);corrupt(broken);
  expect(validSave(broken)).toBe(false);
  for(let i=0;i<2;i++)expect(()=>store.write(broken)).toThrow('Invalid save');
  expect(rows.get(primary)).toBe(saved);
 }
 // No reference to the input object may serve as a validation proof.
 next.attempts[key].history[0].from=99;
 expect(()=>store.write(next)).toThrow('Invalid save');
 expect(store.load().state.attempts[key]).toEqual(completed.attempts[key]);
});
