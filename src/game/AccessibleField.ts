import type {KnowledgeView} from '../core/knowledge';
import {capacityAt,goalAt,isFrozen,isMini,type Board,type Goals} from '../core/rules';
import type {TubePose} from './geometry';

export const colourNames=['голубой','жёлтый','фиолетовый','зелёный','розовый','синий','лимонный','оранжевый'];
export function tubeLabel(board:Board,i:number,rules?:Goals,view?:KnowledgeView){
 const goal=goalAt(rules,i),tube=board[i],parts=[`Колба ${i+1}`];
 if(goal)parts.push('большая, цель: '+colourNames[goal.color]);else if(isMini(rules,i))parts.push('маленькая');
 if(isFrozen(rules,i))parts.push('во льду');
 parts.push(tube.length?`${tube.length} из ${capacityAt(rules,i)}`:'пустая');
 if(tube.length){
  const layers=tube.map((color,d)=>!view||view.known.includes(view.ids[i]?.[d])?colourNames[color]:'скрытый слой');
  parts.push('сверху вниз: '+layers.reverse().join(', '));
 }
 return parts.join('. ');
}

/** DOM controls and Phaser share the resting hit rectangles and the same input handler.
 * Pointer events normally pass through to the original scroll/tap recognizer. */
export class AccessibleField {
 readonly layer=document.createElement('div');
 readonly notice=document.createElement('span');
 private buttons:HTMLButtonElement[]=[];
 constructor(host:HTMLElement,activate:(i:number)=>void){
  this.layer.className='accessible-field';this.notice.className='field-announcement';
  this.notice.setAttribute('role','status');this.notice.setAttribute('aria-atomic','true');host.append(this.layer,this.notice);
  this.layer.onclick=e=>{const target=e.target;if(target instanceof HTMLButtonElement)activate(Number(target.dataset.tube));};
 }
 announce(value:string){this.notice.textContent=value;}
 update(board:Board,rules:Goals|undefined,view:KnowledgeView|undefined,poses:TubePose[],visible:boolean){
  this.layer.hidden=!visible;if(!visible)return;
  while(this.buttons.length>board.length)this.buttons.pop()!.remove();
  board.forEach((_,i)=>{
   const r=poses[i];if(!r)return;
   let b=this.buttons[i];if(!b){b=document.createElement('button');b.type='button';b.dataset.tube=String(i);this.layer.append(b);this.buttons.push(b);}
   const label=tubeLabel(board,i,rules,view);if(b.getAttribute('aria-label')!==label)b.setAttribute('aria-label',label);
   const bounds=`left:${r.x-r.hitW/2}px;top:${(r.hitY??r.y+r.h/2)-r.hitH/2}px;width:${r.hitW}px;height:${r.hitH}px`;
   if(b.dataset.bounds!==bounds){b.style.cssText=bounds;b.dataset.bounds=bounds;}
  });
 }
 selection(index:number|null){this.buttons.forEach((b,i)=>{const v=String(i===index);if(b.getAttribute('aria-pressed')!==v)b.setAttribute('aria-pressed',v);});}
}
