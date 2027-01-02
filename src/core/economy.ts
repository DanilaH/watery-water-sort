import {cloneData} from '../compat';
import type {Save} from './session';
import {levels,knownLevelId,activeKey,attempt,levelByKey,levelFor,levelGoals} from './session';
import {earnedStars} from './progress';
import {validBoard,type Board,type Move} from './rules';
export const ECONOMY={star:10,startHints:3,packHints:3,packPrice:60,adCoins:80,startTubes:3} as const;
export type Wallet={version:1;coins:number;hints:number;shuffles?:number;tubes?:number;awarded:Record<string,number>;receipts:string[];adOrder?:string;adAfter?:number;adAttemptAfter?:number;hintAdvice?:{key:string;move:Move};hintCredits?:Record<string,string[]>};
export const emptyWallet=():Wallet=>({version:1,coins:0,hints:ECONOMY.startHints,shuffles:ECONOMY.startHints,tubes:ECONOMY.startTubes,awarded:{},receipts:[]});
const integer=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
// Per layout, keep more than two full campaign routes (longest seed: 24 moves).
const creditLimit=64;
function validCredits(credits:Wallet['hintCredits']){
 if(credits===undefined)return true;
 return !!credits&&typeof credits==='object'&&!Array.isArray(credits)&&Object.entries(credits).every(([level,keys])=>
  !!levelByKey(level)&&Array.isArray(keys)&&keys.length<=creditLimit&&new Set(keys).size===keys.length&&
  keys.every(k=>typeof k==='string'&&k.length<=128&&/^[01]:[0-7]{0,8}(?:\.[0-7]{0,8}){3,12}$/.test(k)));
}
export function validWallet(w:Wallet){return !!w&&w.version===1&&validCredits(w.hintCredits)&&integer(w.coins)&&integer(w.hints)&&(w.shuffles===undefined||integer(w.shuffles))&&(w.tubes===undefined||integer(w.tubes))&&!!w.awarded&&typeof w.awarded==='object'&&!Array.isArray(w.awarded)&&Object.entries(w.awarded).every(([id,n])=>knownLevelId(id)&&integer(n)&&n<=3)&&Array.isArray(w.receipts)&&w.receipts.every(t=>typeof t==='string'&&t.length>0&&t.length<=100)&&new Set(w.receipts).size===w.receipts.length&&[w.adAfter,w.adAttemptAfter].every(v=>v===undefined||integer(v))&&(w.adOrder===undefined||/^coins:[a-zA-Z0-9-]{1,80}$/.test(w.adOrder))&&(w.hintAdvice===undefined||typeof w.hintAdvice.key==='string'&&w.hintAdvice.key.length<=4096&&!!w.hintAdvice.move&&['from','to','amount','color'].every(k=>integer(w.hintAdvice!.move[k as keyof Move])));}
/** Award only the new high-water mark; called inside the same durable game transaction. */
export function settleEconomy(s:Save):Save{
 const n={...s,wallet:s.wallet?cloneData(s.wallet):emptyWallet()};n.wallet.tubes??=ECONOMY.startTubes;n.wallet.shuffles??=n.wallet.hints;
 const completed=new Set(n.completed);for(let i=0;i<levels.length;i++){const l=levels[i],earned=earnedStars(n,i,completed);const old=n.wallet.awarded[l.id]??0;if(earned>old){n.wallet.coins+=(earned-old)*ECONOMY.star;n.wallet.awarded[l.id]=earned;}}
 return n;
}
export const purchaseHints=(s:Save)=>purchaseBoost(s,'hint');
// A reveal survives Undo but does not change the price of an already owned
// position. Colours are single digits by validBoard. Keep order, empty tubes
// and ice state; the level version fixes goals, frozen tube and mini capacity.
const position=(board:Board,thawed:boolean)=>Number(thawed)+':'+board.map(t=>t.join('')).join('.');
export const adviceKey=(s:Save)=>{const a=attempt(s);return activeKey(s)+'|'+position(a.board,!!a.thawed);};

// 0.60 and 0.61 persisted just the last advice. Retain the right to a safe
// replacement, never use that old move as proof that a solution exists.
function legacyCredit(key?:string){
 if(!key?.startsWith('['))return;
 try{
  const parts:unknown=JSON.parse(key);
  if(!Array.isArray(parts)||parts.length!==4)return;
  const [id,board,thawed,known]=parts;
  const level=levelByKey(id);
  if(!level||level.colors<=2||typeof thawed!=='boolean'||!Array.isArray(known)||!known.every(integer)||
     !validBoard(board,levelGoals(level,thawed)))return;
  return {id,key:position(board,thawed)};
 }catch{return;}
}
export function hasHintCredit(s:Save){
 const w=s.wallet;if(!w)return false;
 const a=attempt(s),id=activeKey(s),key=position(a.board,!!a.thawed);
 if(w.hintCredits?.[id]?.includes(key))return true;
 const previous=legacyCredit(w.hintAdvice?.key);
 return previous?.id===id&&previous.key===key;
}
function remember(w:Wallet,id:string,key:string){
 const credits=w.hintCredits??={};
 const current=credits[id]??[];
 credits[id]=[key,...current.filter(k=>k!==key)].slice(0,creditLimit);
}
export function ownHint(s:Save,key:string,move:Move,free=false):Save|undefined{
 const w=s.wallet;
 if(!w)return;
 if(key!==adviceKey(s))return free?s:undefined;
 const previous=w.hintAdvice;
 if(previous?.key===key&&['from','to','color','amount'].every(k=>previous.move[k as keyof Move]===move[k as keyof Move]))return s;
 const charge=!free&&!hasHintCredit(s);
 if(charge&&!w.hints)return;
 const n=cloneData(s),wallet=n.wallet!;
 // Migrate on the next confirmed hint only, including when switching levels.
 const legacy=legacyCredit(previous?.key);
 if(legacy)remember(wallet,legacy.id,legacy.key);
 // Recovery on a paid level also grants a replayable, zero-cost hint.
 if(levelFor(s).colors>2){
  const a=attempt(s);
  remember(wallet,activeKey(s),position(a.board,!!a.thawed));
 }
 if(charge){wallet.shuffles??=boostStock(w,'shuffle');wallet.hints--;}
 wallet.hintAdvice={key,move:{...move}};n.revision++;return n;
}
export function creditCoins(s:Save,token:string,order:string):Save|undefined{
 if(!s.wallet)return;
 if(s.wallet.receipts.includes(token))return s;
 // Native earned receipts remain authoritative even if recovery used a pre-offer backup.
 // Deduplicate the durable effect before acknowledging; never depend on the open dialog.
 if(!/^coins:[a-zA-Z0-9-]{1,80}$/.test(order))return;
 const n=cloneData(s);n.wallet!.coins+=ECONOMY.adCoins;n.wallet!.receipts.push(token);if(n.wallet!.adOrder===order)delete n.wallet!.adOrder;n.revision++;return n;
}

export type Boost='hint'|'shuffle'|'tube';
export const boostStock=(w:Wallet,kind:Boost)=>kind==='hint'?w.hints:kind==='shuffle'?w.shuffles??w.hints:w.tubes??ECONOMY.startTubes;
const boostFields={hint:'hints',shuffle:'shuffles',tube:'tubes'} as const;
export function purchaseBoost(s:Save,kind:Boost):Save|undefined{
 if(!s.wallet||s.wallet.coins<ECONOMY.packPrice)return;const n=cloneData(s);n.wallet!.coins-=ECONOMY.packPrice;
 n.wallet!.shuffles??=boostStock(s.wallet,'shuffle');
 n.wallet![boostFields[kind]]=boostStock(s.wallet,kind)+ECONOMY.packHints;n.revision++;return n;
}
export function spendBoost(s:Save,kind:Boost):Save|undefined{
 if(!s.wallet)return;const count=boostStock(s.wallet,kind);if(!count)return;
 const n=cloneData(s);n.wallet!.shuffles??=boostStock(s.wallet,'shuffle');
 n.wallet![boostFields[kind]]=count-1;n.revision++;return n;
}
export function tubeTarget(key:string,number:number){return `tube:${key}:${number}`;}
export function parseTubeTarget(target:string){const m=/^tube:(water-\d{3}@\d+):([123])$/.exec(target);return m?{key:m[1],number:Number(m[2])}:/^water-\d{3}@\d+$/.test(target)?{key:target,number:1}:undefined;}
