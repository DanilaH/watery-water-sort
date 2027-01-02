import {campaign} from '../core/campaign';
import {playerMoves} from '../core/goalStart';
import {CAPACITY, capacityAt, goalAt, goalList, isMini, miniIndex, moveFor, moves, sealedTube, type Board, type Move} from '../core/rules';
import {attempt, goalFor, levelFor, levels, type Save} from '../core/session';
import {colourNames} from './AccessibleField';

type Guide = {text:string; arrow?:number};
const firstGoal=campaign.find(i=>levels[i].goal||levels[i].goals?.length);
const firstMini=campaign.find(i=>levels[i].mini!==undefined);

/** The first puzzle has two halves of each colour. Follow the board, not the
 * authored witness: either source and either empty tube are good openings. */
function firstColour(board:Board,selected:number|null):Guide{
 if(board.some((_,i)=>sealedTube(board,i))){
  if(selected!==null&&sealedTube(board,selected))return {text:'Этот цвет собран. Выбери другую колбу'};
  return {text:selected===null?'Собери оставшийся цвет':'Нажми на такой же цвет сверху'};
 }
 const legal=moves(board);
 const joins=legal.filter(m=>board[m.to].length>0);
 const choice=joins.find(m=>m.from===selected)??joins.find(m=>m.to===selected)??joins[0];
 if(!choice){
  const source=selected??levels[campaign[0]].witness[0].from;
  const move=legal.find(m=>m.from===source)??legal[0];
  return selected===null
   ? {text:'Нажми на цветную\u00a0колбу, потом на пустую',arrow:move?.from}
   : {text:'Теперь нажми на пустую колбу',arrow:move?.to};
 }
 if(selected===choice.from)return {text:'Нажми на тот же цвет под стрелкой',arrow:choice.to};
 // The next tap switches sources. Never suggest it if that tap would pour.
 const canSwitch=selected===null||!moveFor(board,selected,choice.from);
 if(canSwitch&&selected===choice.to&&board[choice.from].length===CAPACITY){
  return {text:'Выбери полную колбу, чтобы лить из неё',arrow:choice.from};
 }
 return {text:`Собери ${colourNames[choice.color]} в одну колбу`,arrow:canSwitch?choice.from:undefined};
}

/** No hint search or spent resources. This only describes visible rules. */
export function fieldGuide(s:Save,selected:number|null,previous?:number|null):Guide{
 const a=attempt(s),board=a.board,rules=goalFor(s),firstVisit=!s.completed.includes(levelFor(s).id);
 const early=firstVisit&&s.current===campaign[0];
 if(selected!==null){
  if(!board.some((_,to)=>moveFor(board,selected,to,rules)))return {text:'Из этой колбы пока некуда перелить'};
  if(previous!=null&&board[selected].length===capacityAt(rules,selected)&&moveFor(board,selected,previous,rules)){
   // A legal reverse pour may itself be a trap outside the teaching puzzle.
   return early?{text:'Колба полна. Перелей из неё',arrow:previous}:{text:'Колба полна. Из неё можно лить'};
  }
 }
 if(early)return firstColour(board,selected);
 if(firstVisit&&!playerMoves(a)){
  if(s.current===firstGoal){
   const goal=goalList(rules)[0];
   const move=goal&&moves(board,rules).find(m=>m.to===goal.index&&(selected===null||m.from===selected));
   return {text:selected===null?'В большую колбу собирай только её цвет':'',arrow:move&&(selected===null?move.from:move.to)};
  }
 }
 const mini=miniIndex(rules);
 if(firstVisit&&s.current===firstMini&&mini!==undefined){
  if(!playerMoves(a))return {text:'В маленькую колбу помещаются два слоя'};
  if(selected===null&&board[mini].length)return {text:'В конце оставь маленькую колбу пустой'};
 }
 if(s.current===campaign[0]||s.current===campaign[1])return {
  text:selected===null?'Одинаковые верхние слои льются вместе':'Лей в пустую колбу или на такой же цвет'
 };
 return {text:''};
}

function exposedMatch(board:Board,m:Move){
 const colour=board[m.from][board[m.from].length-m.amount-1];
 if(colour!==undefined&&colour!==m.color&&board.some((tube,i)=>i!==m.from&&i!==m.to&&tube[tube.length-1]===colour)){
  return colourNames[colour];
 }
}

/** After a recovery the player still chooses both tubes. Keep the second
 * pointer as quiet as the first puzzle, without preselecting a source. */
export function recoveryGuide(s:Save,m:Move,selected:number|null):Guide|undefined{
 if(levelFor(s).hidden)return;
 if(selected===m.from)return {text:'Теперь нажми на колбу со стрелкой',arrow:m.to};
 if(selected!==null)return;
 const exposed=exposedMatch(attempt(s).board,m);
 return {text:exposed?`Открой ${exposed} слой`:'Выбери колбу под стрелкой',arrow:m.from};
}

/** Explain only the verified move. Never read below a covered layer or reveal
 * a hidden colour, even when that move follows a rollback. */
export function hintGuidance(s:Save,m:Move,recovered:boolean){
 const plain='Перелей в колбу со стрелкой';
 if(!recovered||levelFor(s).hidden)return plain;
 const {board}=attempt(s),rules=goalFor(s);
 if(goalAt(rules,m.to))return 'Перелей в большую колбу со стрелкой';
 if(isMini(rules,m.to))return 'Перелей в маленькую колбу со стрелкой';
 if(m.amount===2&&!board[m.to].length)return 'Перелей по стрелке, чтобы освободить два места';
 const exposed=exposedMatch(board,m);
 if(exposed)return `Перелей по стрелке, чтобы открыть ${exposed} слой`;
 if(!board[m.to].length&&board.some((tube,i)=>i!==m.from&&tube[tube.length-1]===m.color)){
  return `Перелей по стрелке. Здесь можно собрать ${colourNames[m.color]}`;
 }
 return plain;
}
