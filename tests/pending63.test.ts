import {expect,test} from 'vitest';
import {PendingPours} from '../src/game/PendingPours';
import {moveFor,transition,won} from '../src/core/rules';
import {attempt,fresh,moved,seededRestart,undone,validSave} from '../src/core/session';

const start=()=>seededRestart(fresh());
test('project two pairs without modifying liquid, wallet, history or a saved attempt',()=>{
 const s=start(),b=attempt(s).board;
 const first=transition(b,moveFor(b,0,2)!);
 const snapshot=JSON.stringify(first),q=new PendingPours();
 const second=moveFor(first.board,1,0)!;
 expect(q.enqueue(first,second)).toBe(true);
 expect(moveFor(first.board,1,2)).toBeNull();
 const third=moveFor(q.projected!.board,1,2)!;
 expect(q.enqueue(first,third)).toBe(true);
 expect(q.full).toBe(true);
 expect(won(q.projected!.board)).toBe(true);
 expect(q.enqueue(first,second)).toBe(false);
 expect(JSON.stringify(first)).toBe(snapshot);
 expect(q.take(first.board)).toEqual(second);
 expect(q.take(transition(first.board,second).board)).toEqual(third);
 expect(q.count).toBe(0);
 expect(attempt(s).history).toEqual([]);
});
test('a changed amount invalidates all pending actions even if the indices still fit',()=>{
 const b=attempt(start()).board,q=new PendingPours();
 q.enqueue({board:b},moveFor(b,0,2)!);
 q.enqueue({board:b},moveFor(q.projected!.board,1,0)!);
 const changed=b.map(t=>t.slice());changed[3].push(changed[0].pop()!);
 expect(moveFor(changed,0,2)?.amount).toBe(1);
 expect(q.take(changed)).toBeNull();
 expect(q.count).toBe(0);
});
test('the first colour mark survives Undo and reload and resets on a new attempt',()=>{
 let s=start();
 const play=(i:number,j:number)=>{s=moved(s,moveFor(attempt(s).board,i,j)!);};
 play(0,2);expect(attempt(s).madeColor).toBeUndefined();
 play(1,0);expect(attempt(s).madeColor).toBe(true);
 s=JSON.parse(JSON.stringify(undone(s)));
 expect(validSave(s)).toBe(true);
 expect(attempt(s).madeColor).toBe(true);
 expect(attempt(seededRestart(s)).madeColor).toBeUndefined();
});
