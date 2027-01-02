import {campaign} from '../core/campaign';
import {firstGoal,firstMini,firstIce,firstHidden} from '../core/lessons';
import {playerMoves} from '../core/goalStart';
import {CAPACITY, capacityAt, goalAt, goalList, iceIndex, iceOpen, isMini, miniIndex, moveFor, moves, sealedTube, type Board, type Goals, type Move} from '../core/rules';
import {attempt, goalFor, knowledgeFor, levelFor, levels, type Save} from '../core/session';
import {colourNames} from './AccessibleField';

type Guide = {text:string; arrow?:number};

/** The first puzzle has two halves of each colour. Follow the board, not the
 * authored witness: either source and either empty tube are good openings. */
function firstColour(board:Board,selected:number|null):Guide{
 if(board.some((_,i)=>sealedTube(board,i))){
  if(selected!==null&&sealedTube(board,selected))return {text:'Этот цвет собран. Выбери другую колбу'};
  return {text:'Собери оставшийся цвет'};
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

// Describe a useful, whole pour. Don't suggest moving a sorted stack to
// another empty tube, or promise both layers when only one would fit.
const coloursPlural=['голубых','жёлтых','фиолетовых','зелёных','розовых','синих','лимонных','оранжевых'];
function groupLesson(board:Board,rules:Goals|undefined,selected:number|null,previous?:number|null):Guide{
 const legal=moves(board,rules).filter(m=>selected===null||m.from===selected);
 // A tap on another full source changes selection. Explain what will leave
 // the newly lifted tube, including the single layer beside the first pair.
 if(previous!=null&&selected!==null&&board[selected].length===capacityAt(rules,selected)){
  const empty=legal.find(m=>!board[m.to].length);
  if(empty&&empty.amount<board[selected].length){
   const amount=['','один слой','два слоя','три слоя'][empty.amount];
   const join=legal.find(m=>board[m.to].length>0&&m.amount===empty.amount);
   return {text:`Колба полна. Перелей из неё ${amount}`,arrow:(join??empty).to};
  }
 }
 const move=legal.find(m=>{
  if(m.amount<2)return false;
  const tube=board[m.from],below=tube.length-m.amount-1;
  return below>=0&&tube[below]!==m.color&&legal.every(other=>other.from!==m.from||other.amount===m.amount);
 });
 if(!move)return {text:''};
 if(selected===null)return {text:`${move.amount===2?'Два':'Три'} ${coloursPlural[move.color]} слоя перельются вместе`,arrow:move.from};
 // After a single pour, put the group onto the matching colour if it fits.
 const join=legal.find(m=>board[m.to].length>0);
 return join?{text:'Нажми на тот же цвет под стрелкой',arrow:join.to}:{text:'Нажми на пустую колбу',arrow:move.to};
}

/** No hint search or spent resources. This only describes visible rules. */
export function fieldGuide(s:Save,selected:number|null,previous?:number|null):Guide{
 const a=attempt(s),board=a.board,rules=goalFor(s),level=levelFor(s),firstVisit=!s.completed.includes(level.id);
 const early=firstVisit&&s.current===campaign[0];
 const pair=firstVisit&&s.current===campaign[1]&&!level.hidden&&!a.history.some(m=>m.amount>1);
 if(selected!==null){
  if(!board.some((_,to)=>moveFor(board,selected,to,rules)))return {text:'Из этой колбы пока некуда перелить'};
  if(!pair&&previous!=null&&board[selected].length===capacityAt(rules,selected)&&moveFor(board,selected,previous,rules)){
   // A legal reverse pour may itself be a trap outside the teaching puzzle.
   return early?{text:'Колба полна. Перелей из неё',arrow:previous}:{text:'Колба полна. Из неё можно лить'};
  }
 }
 if(early)return firstColour(board,selected);
 if(!firstVisit)return {text:''};
 const count=playerMoves(a);
 if(pair)return groupLesson(board,rules,selected,previous);
 if(s.current===campaign[2]&&count===1)return {text:'Кнопка «Отмена» вернёт ход'};
 if(s.current===firstGoal&&!count){
  const goal=goalList(rules)[0];
  if(goal){
   const move=moves(board,rules).find(m=>m.to===goal.index&&(selected===null||m.from===selected));
   return {text:`Собери ${colourNames[goal.color]} в большой колбе`,arrow:move&&(selected===null?move.from:move.to)};
  }
 }
 const mini=miniIndex(rules);
 if(s.current===firstMini&&mini!==undefined){
  if(!count)return {text:'В маленькую колбу помещаются два слоя'};
  if(count===1&&board[mini].length)return {text:'В конце оставь маленькую колбу пустой'};
 }
 const ice=iceIndex(rules);
 if(s.current===firstIce&&ice!==undefined&&!iceOpen(rules)){
  // Only name a colour if all of it is visible outside the frozen tube.
  const free=level.hidden?[]:[...new Set(board.flat())].filter(c=>!board[ice].includes(c));
  return {text:`Собери ${free.length===1?colourNames[free[0]]:'один цвет'} в одну колбу, и лёд растает`};
 }
 if(s.current===firstHidden&&level.hidden){
  if(!count&&!a.known?.length)return {text:'Цвет под «?» откроется, когда окажется сверху'};
  // It can take several pours before the first question mark reaches the top.
  if(a.known?.length===1&&a.history.length){
   const source=a.history[a.history.length-1].from;
   const layers=knowledgeFor(s)?.ids[source];
   if(layers&&layers[layers.length-1]===a.known[0])return {text:'Отмена не спрячет открытые цвета'};
  }
 }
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
 if(levelFor(s).hidden||selected!==null&&selected!==m.from)return;
 const exposed=exposedMatch(attempt(s).board,m);
 return {text:exposed?`Открой ${exposed} слой`:'',arrow:selected===null?m.from:m.to};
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
