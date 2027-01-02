import {extensionHard} from './extension';
import {stageNumber} from './campaign';
import {levels} from './session';

const originalStages=new Set([15,18,26,...Array.from({length:17},(_,i)=>20+i*5)]);
// A unique viable first pour, or two consecutive narrow choices. Use IDs
// here so a change in presentation order never moves the label to a new board.
const narrowStarts=new Set(['water-164','water-174','water-221','water-252','water-292']);
export function isHard(index:number){
 const id=levels[index].id;
 return originalStages.has(stageNumber(index))||extensionHard(id)||narrowStarts.has(id);
}
