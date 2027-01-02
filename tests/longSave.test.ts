import {beforeAll,expect,test} from 'vitest';
import {campaign} from '../src/core/campaign';
import {settleEconomy} from '../src/core/economy';
import {solveHint} from '../src/core/hintSolver';
import {totalStars} from '../src/core/progress';
import {activeKey,attempt,fresh,goalFor,levelKey,moved,seededRestart,type Save} from '../src/core/session';
import {SaveStore} from '../src/platform/storage';

const primary='water-sort-v1',backup=primary+'-backup';
function storage(disk:Map<string,string>){
 return new SaveStore({getItem:key=>disk.get(key)??null,setItem:(key,value)=>{disk.set(key,value);}});
}

let finished:Save,resumed:Save;
const snapshots=new Map<string,string>();
beforeAll(()=>{
 let s=fresh();
 for(const current of campaign){
  s=seededRestart({...s,current});
  const route=solveHint(attempt(s).board,goalFor(s),activeKey(s));
  if(route.status!=='FOUND'||route.nodes)throw Error('Missing prepared route for '+activeKey(s));
  for(const move of route.path)s=moved(s,move);
 }
 finished=settleEconomy(s);
 expect(finished.completed).toHaveLength(500);
 expect(totalStars(finished)).toBe(1500);
 const replay=seededRestart({...finished,current:campaign[0]});
 const route=solveHint(attempt(replay).board,goalFor(replay),activeKey(replay));
 if(route.status!=='FOUND')throw Error('Missing first move');
 resumed=settleEconomy(moved(replay,route.path[0]));
 const writer=storage(snapshots);
 writer.write(structuredClone(finished));
 writer.write(structuredClone(resumed));
},15000);

test('both full campaign snapshots stay small and a cold load preserves every record',()=>{
 for(const key of [primary,backup]){
  const raw=snapshots.get(key);
  expect(raw).toBeTruthy();
  expect(new TextEncoder().encode(raw).byteLength).toBeLessThan(400_000);
 }
 const loaded=storage(new Map(snapshots)).load();
 expect(loaded.recovered||loaded.corrupt||loaded.unavailable||loaded.future).toBeFalsy();
 expect(loaded.state).toEqual(resumed);
},10000);

test('a truncated primary restores the entire previous 500-level profile and survives a repair write',()=>{
 const disk=new Map(snapshots),store=storage(disk);
 disk.set(primary,disk.get(primary)!.slice(0,-20));
 const restored=store.load();
 expect(restored.recovered).toBe(true);
 expect(restored.state).toEqual(finished);
 store.write(resumed);
 expect(disk.get(backup)).toBe(snapshots.get(backup));
 expect(storage(disk).load().state).toEqual(resumed);
},10000);

test('changing an archived move in place invalidates the writer proof and leaves both slots intact',()=>{
 const disk=new Map(snapshots),writer=storage(disk);
 const {state}=writer.load();
 writer.write(state);
 const before=new Map(disk);
 state.attempts[levelKey(campaign[499])].history[0].amount=0;
 expect(()=>writer.write(state)).toThrow('Invalid save');
 expect(disk).toEqual(before);
},10000);

test('an out-of-range packed move falls back, and unsupported encodings stay read-only',()=>{
 const disk=new Map(snapshots);
 const data=JSON.parse(disk.get(primary)!);
 data.best[levelKey(campaign[0])].history[0]=65536;
 disk.set(primary,JSON.stringify(data));
 const loaded=storage(disk).load();
 expect(loaded.recovered).toBe(true);
 expect(loaded.state).toEqual(finished);
 data.moveFormat='newer-format';
 disk.set(primary,JSON.stringify(data));
 const writer=storage(disk);
 expect(writer.load().future).toBe(true);
 expect(()=>writer.write(finished)).toThrow();
},10000);
