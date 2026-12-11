import {test,expect} from 'vitest';
import {fresh,levelKey} from '../src/core/session';
import {reconcileReceipt} from '../src/core/receipt';
import {SaveStore,NewerSave} from '../src/platform/storage';

test('a legacy tube grant and its token are persisted together, and redelivery cannot grant it again',()=>{
 const s=fresh(),r={token:'old-order',level:levelKey(2)},applied=reconcileReceipt(s,r)!;
 expect(applied.state.attempts[r.level].extra).toBe(true);expect(applied.state.wallet!.receipts).toContain(r.token);expect(s.wallet!.receipts).toEqual([]);
 const reboot=JSON.parse(JSON.stringify(applied.state));expect(reconcileReceipt(reboot,r)).toEqual({state:reboot,granted:null});
});
test('an unsupported entitlement is never treated as committed',()=>{
 const s=fresh();for(const level of ['gems:future','tube:water-999@1:1',levelKey(0)])expect(reconcileReceipt(s,{token:'earned',level})).toBeUndefined();
});
for(const swapped of [false,true])for(const patch of [{schema:2},{wallet:{version:2}},{campaignVersion:2}])test('newer format in either slot stays read-only '+swapped+JSON.stringify(patch),()=>{
 const rows=new Map<string,string>(),store=new SaveStore({getItem:k=>rows.get(k)??null,setItem:(k,v)=>{rows.set(k,v);}});
 const s=fresh();store.write(s);store.write(s);
 rows.set('water-sort-v1'+(swapped?'-backup':''),JSON.stringify({...s,...patch}));const bytes=[...rows];
 expect(store.load().future).toBe(true);expect(()=>store.write(s)).toThrow(NewerSave);expect([...rows]).toEqual(bytes);
});
test('externally damaged primary with the same revision never replaces the good backup',()=>{
 const rows=new Map<string,string>(),store=new SaveStore({getItem:k=>rows.get(k)??null,setItem:(k,v)=>{rows.set(k,v);}});
 const s=fresh();store.write(s);store.write(s);const backup=rows.get('water-sort-v1-backup');
 rows.set('water-sort-v1',JSON.stringify({...s,completed:['not-a-level']}));store.write(s);expect(rows.get('water-sort-v1-backup')).toBe(backup);
});
