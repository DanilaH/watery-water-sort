import {moveFor,transition,won,type Board,type Goals,type Move} from '../core/rules';

type Position={board:Board;rules?:Goals};

/** At most two future pours. Predicted liquid is for hit testing only. The
 * durable attempt and the renderer advance one move at a time, on dispatch. */
export class PendingPours {
 private steps:{move:Move;after:Position}[]=[];
 get count(){return this.steps.length;}
 get first(){return this.steps[0]?.move;}
 get projected():Position|undefined{return this.steps[this.count-1]?.after;}
 get full(){return this.count>=2;}
 clear(){this.steps.length=0;}

 enqueue(current:Position,move:Move){
  const {board,rules}=this.projected??current;
  if(this.full||won(board,rules))return false;
  this.steps.push({move,after:transition(board,move,rules)});
  return true;
 }

 /** Recheck even when the source/target indices are still valid. Never
  * silently substitute a different amount or colour for the one accepted. */
 take(board:Board,rules?:Goals){
  const q=this.steps.shift()?.move;
  if(!q)return null;
  const actual=moveFor(board,q.from,q.to,rules);
  if(!actual||actual.amount!==q.amount||actual.color!==q.color){
   this.clear();
   return null;
  }
  return actual;
 }
}
