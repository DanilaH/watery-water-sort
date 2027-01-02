import ShuffleWorker from './core/shuffle.worker?worker';
import SolverWorker from './core/solver.worker?worker';
import StallWorker from './core/stall.worker?worker';
import {cloneData, lastItem, newId, replaceChildren} from './compat';
import {reconcileReceipt} from './core/receipt';
import {playerDidMove} from './core/session';
import {AccessibleField,colourNames} from './game/AccessibleField';
import {fieldGuide,hintGuidance,recoveryGuide} from './game/fieldGuide';
import {reflectExploration} from './platform/exploration';
import {fieldHeight} from './game/geometry';
import {extraCount,scoreMoves,type Shuffle} from './core/assist';
import {observeStartup,revealStartup} from './platform/startup';
import {playerMoves} from './core/goalStart';
import {Ads} from './platform/ads';
import {ECONOMY,settleEconomy,ownHint,adviceKey,hasHintCredit,purchaseBoost,spendBoost,boostStock,type Boost} from './core/economy';
import {CoinReward} from './game/CoinReward';
import {Analytics,type EventName,type EventData} from './platform/analytics';
import {AttemptEntries,tutorialMilestones} from './platform/attemptAnalytics';
import {HintRoute} from './core/hintRoute';
import {campaign,stageNumber,continuation,available as levelAvailable} from './core/campaign';
import {hasUnknown} from './core/knowledge';
import RecoveryWorker from './core/recovery.worker?worker';
import {applyRecovery,type RecoveryPlan} from './core/recovery';
import Phaser from 'phaser';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import './style.css';
import './ui29.css';
import './finish30.css';
import './ambient32.css';
import './economy42.css';
import './play48.css';
import './entry53.css';
import './pause55.css';
import './motion56.css';
import './webview.css';
import './fieldGuide.css';
import './menu65.css';
import {mountAmbient} from './game/Ambient';
import {showOrderNotice,hideOrderNotice} from './game/OrderNotice';
import {mountHomeHero} from './game/HomeHero';
import { Sound } from './audio/sound';
import { WaterScene } from './game/WaterScene';
import { goalList, goalAt, isMini, iceIndex, iceOpen, moveFor, sealedTube, won, moves, type Move } from './core/rules';
import { attempt, levels, moved, undone, seededRestart, enterLevel, mapLevel, activeKey, levelByKey, levelFor, offerExtra, displaySlots, grantExtra, goalFor, knowledgeFor, reshuffled, type Save } from './core/session';
import { SaveStore, NewerSave, UncertainSave } from './platform/storage';
import {stars,targets} from './core/ratings';
import {Rewarded,type Receipt} from './platform/rewarded';
import {THEMES,themeFor} from './core/themes';
import {positionKey,type Result} from './core/solver';
import {TouchFeedback,type Touch} from './platform/haptics';
import {renderVictoryTitle,renderResultStars,renderPotentialStars} from './game/VictoryUI';
import {StarReward} from './game/StarReward';
import {totalStars,earnedStars} from './core/progress';
import {isHard} from './core/difficulty';
window.waterStartup?.loading();
const touch=new TouchFeedback();
const ads=new Ads(document.getElementById('banner-slot')!);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let guideEntrance:Animation|undefined;
const ambient=mountAmbient();
const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const dialog=$<HTMLDialogElement>('dialog'),content=$('dialog-content'),audio=new Sound(),store=new SaveStore(()=>localStorage);
const reward=new StarReward($('earned-stars'),[$('star-total'),$('home-star-total')]);
const coinReward=new CoinReward($('earned-coins'),$('wallet'),()=>audio.collect());
let pendingCoins=0,interstitialBusy=false;
let pendingNext:{id:string;source:number;key:string;next:number|undefined;ready:boolean}|undefined;
let pendingStars:{before:number;earned:number;total:number}|undefined;
const loaded=store.load();let state=settleEconomy(loaded.state),locked=loaded.corrupt||loaded.unavailable||!!loaded.future;
audio.setEnabled(state.settings.sound);if(state.settings.sound)void audio.load();
const recoveryText=(result:ReturnType<SaveStore['load']>)=>result.newerBackup?'Загружена более новая резервная копия':result.recovered?'Откат к резервной копии':'';
let recoveryNotice=recoveryText(loaded);
let homeHero:Awaited<ReturnType<typeof mountHomeHero>>;
const homeHeroReady=mountHomeHero().then(hero=>{homeHero=hero;paint();});
const scene=new WaterScene('water');
const pending=scene.pending;
const fieldAccess=new AccessibleField($('board'),i=>scene.onTap(i));
void reflectExploration($('board'));
// Downsample on 1× displays; retain native detail on common 2.5–3× phones.
const density=Math.min(3,Math.max(2,devicePixelRatio));
scene.setViewport($('board').clientWidth,$('board').clientHeight,density);
const game=new Phaser.Game({input:{touch:{capture:false}},type:Phaser.AUTO,parent:'board',transparent:true,antialias:true,scale:{mode:Phaser.Scale.NONE,width:Math.round($('board').clientWidth*density),height:Math.round($('board').clientHeight*density)},scene:[scene],audio:{noAudio:true}});
let previousSize='';
let entryRequest:string|undefined;
let mixActive=false,assistFrame=0,assistRequestId=0;
let assistWorker:Worker|undefined,assistTimer:ReturnType<typeof setTimeout>|undefined;
let worker:Worker|undefined,requestId=0,searching=false,lastMove:Move|null=null,kind:'pour'|'undo'='pour',newColor=false,pendingIce:number|null=null,pendingReveal=false;
let searchTimer:number|undefined;
let cancelRecovery:(()=>void)|undefined;
let deadRevision:number|null=null;
const checkedPositions=new Map<string,Result['status']>();
let stallWorker:Worker|undefined,stallTimer:number|undefined,checkingPosition:string|undefined;
let signaledStall:string|undefined;
let resumedAwaitingMove=false;
let hintRevision=-1;
let hintSource:'free'|'repeat'|'spent'|'recovery'|'recovery_follow'|undefined;
const stallKey=()=>activeKey(state)+':'+positionKey(attempt(state).board,goalFor(state));
function cancelStall(){stallWorker?.terminate();stallWorker=undefined;checkingPosition=undefined;clearTimeout(stallTimer);}
function checkPosition(){
 const a=attempt(state),rules=goalFor(state),key=stallKey();
 if(checkingPosition===key)return;
 cancelStall();
 // An untouched level has an authored solution. Check changed or restored boards proactively.
 if(atHome||blockers.size||(!playerMoves(a)&&!a.shuffles?.length)||checkedPositions.has(key)||hintRoute.get(a.board,rules)||!moves(a.board,rules).length||won(a.board,rules))return;
 try{
  const probe=new StallWorker();
  stallWorker=probe;checkingPosition=key;
  probe.onmessage=({data:status}:MessageEvent<Result['status']>)=>{
   if(stallWorker!==probe)return;cancelStall();
   if(checkedPositions.size>=256)checkedPositions.delete(checkedPositions.keys().next().value!);
   if(status!=='UNKNOWN')checkedPositions.set(key,status);
   if(!blockers.size&&!scene.busy&&stallKey()===key){paint();message(guidance());}
  };
  probe.onerror=e=>{e.preventDefault();if(stallWorker===probe)cancelStall();};
  // Startup can take over a second in a cold WebView. Allow time to load
  // the worker separately from its 450 ms search budget. Input stays live.
  stallTimer=window.setTimeout(()=>{if(stallWorker===probe)cancelStall();},3500);
  probe.postMessage({board:attempt(state).board,rules:goalFor(state)});
 }catch{cancelStall();}
}
function stuck(){
 const board=attempt(state).board,rules=goalFor(state);
 if(scene.busy||won(board,rules))return '';
 if(!moves(board,rules).length)return 'Нет доступных ходов';
 if(deadRevision===state.revision||checkedPositions.get(stallKey())==='UNSOLVABLE')return 'Так цвета не собрать';
 return '';
}

const hintRoute=new HintRoute();
const blockers=new Set<string>();
let attemptEntries=new AttemptEntries(state);
const analytics=new Analytics();let activeSince:number|undefined,activeMs=0;
function measureActive(){if(activeSince!==undefined){activeMs+=performance.now()-activeSince;activeSince=undefined;}}
function syncActive(){measureActive();if(!atHome&&!blockers.size&&!document.hidden)activeSince=performance.now();}
function track(name:EventName,extra:Partial<EventData>={},index=state.current,snapshot=state){const a=attempt({...snapshot,current:index});analytics.emit(name,{attempt_id:activeKey(snapshot,index)+':'+(a.startedAtRevision??'legacy'),level:activeKey(snapshot,index),stage:stageNumber(index),revision:snapshot.revision,moves:playerMoves(a),extra:a.extra,active_ms:Math.round(activeMs+(activeSince===undefined?0:performance.now()-activeSince)),...extra});}
let atHome=true,rewardBusy=false,recoveringRewards=false;
const rewarded=new Rewarded();let pendingReceipt:Receipt|undefined;
const hasStarted=()=>Object.keys(state.attempts).length>0||state.completed.length>0;
function haptic(event:Touch='select',heavy=false){touch.enabled=state.settings.haptics!==false;touch.blocked=event==='ui'?[...blockers].some(b=>b!=='home'&&b!=='dialog'):blockers.size>0;touch.play(event,heavy);}
function message(note:string|ReturnType<typeof fieldGuide>,important=false){
 fieldAccess.selection(scene.selected);
 const text=typeof note==='string'?note:note.text;
 const value=important?text:recoveryNotice||text;
 scene.coachTube=typeof note==='string'||atHome||blockers.size||scene.busy||scene.hintMove||value!==text?null:note.arrow??null;
 const status=$('status');
 if(status.textContent!==value){
  guideEntrance?.cancel();
  status.textContent=value;
  if(value&&!important&&!scene.busy&&!atHome&&!blockers.size&&!reduced.matches&&!status.parentElement?.classList.contains('is-stuck')){
   guideEntrance=status.animate([{opacity:.65,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:155,easing:'ease-out'});
  }
 }
 $('objective').hidden=!!value||!goalFor(state)||!$('objective').textContent||document.body.classList.contains('finished');
}
function guidance(previous?:number|null){
 if(won(attempt(state).board,goalFor(state)))return '';
 if(pending.full)return 'Два хода выбраны · фон — отмена';
 if(pending.count)return scene.selected===null?'Следующий ход выбран · фон — отмена':'Следующий ход: выбери цель';
 const dead=stuck();if(dead)return dead;
 if(scene.hintMove)return hintGuidance(state,scene.hintMove,hintSource==='recovery'||hintSource==='recovery_follow');
 const follow=!scene.busy&&hintRoute.guide(attempt(state).board,goalFor(state));
 if(follow){
  const guide=recoveryGuide(state,follow,scene.selected);
  if(guide)return guide;
 }
 if(scene.selected!==null&&scene.busy)return 'Следующий ход: выбери цель';
 return fieldGuide(state,scene.selected,previous);
}
function cancelSearch(){clearTimeout(searchTimer);worker?.terminate();worker=undefined;requestId++;searching=false;}
function clearSelection(){hintSource=undefined;scene.selected=null;scene.hintMove=null;}
function clearIntent(){pending.clear();clearSelection();}
function stopRecoveryGuide(){
 if(hintRoute.guide(attempt(state).board,goalFor(state),true))fieldAccess.announce('');
 hintRoute.stopGuide();
}
function interrupt(){cancelRecovery?.();stopRecoveryGuide();cancelStall();mixActive=false;cancelAnimationFrame(assistFrame);$('board').classList.remove('mixing48');$('board').querySelectorAll('.shuffle-veil').forEach(e=>e.remove());if(assistWorker&&dialog.open){const h=content.querySelector('h2');if(h)h.textContent='Перемешивание отменено';const p=content.querySelector('.dialog-body p');if(p)p.textContent='Заряд сохранён.';}cancelAssist();pendingReveal=false;pendingIce=null;reward.cancel();coinReward.cancel();$('earned-coins').hidden=true;pendingCoins=0;pendingStars=undefined;scene.resetEffects();clearIntent();cancelSearch();audio.stop();scene.setBoard(attempt(state).board);}
let rendered=false;
function syncLoop(){document.body.dataset.gamePaused=String(blockers.size>0);if(!rendered)return;if(blockers.size)game.loop.sleep();else game.loop.wake();}
// Asset completion can run outside the frame loop. Let Phaser draw the scene
// once before putting the board to sleep behind the home screen.
const firstFrame=new Promise<void>(resolve=>{
 scene.onReady=()=>{
  scene.events.once(Phaser.Scenes.Events.RENDER,()=>game.events.once(Phaser.Core.Events.POST_RENDER,()=>{
   rendered=true;syncLoop();resolve();
  }));
  paint();completeEntry();
 };
});
function block(reason:string,on:boolean){measureActive();if(on){blockers.add(reason);interrupt();}else blockers.delete(reason);touch.blocked=blockers.size>0;audio.block([...blockers].some(x=>x!=='dialog'&&x!=='home'));paint();syncLoop();syncActive();if(!on){completePendingNext();completeEntry();checkPosition();}}
function commit(next:Save){try{next=settleEconomy(next);store.write(next);state=next;recoveryNotice='';$('home-error').hidden=true;return true;}catch(e){track('save_error',{reason:e instanceof NewerSave?'future':e instanceof UncertainSave?'uncertain':'write'});if(e instanceof NewerSave||e instanceof UncertainSave){locked=true;if(e instanceof NewerSave)showFuture();else showReadFailure();return false;}paint();const error='Не удалось сохранить. Изменение не принято — попробуй ещё раз.';message(error,true);if(atHome&&!dialog.open){$('home-error').textContent=error;$('home-error').hidden=false;}if(dialog.open){const body=content.querySelector('.dialog-body');let note=body?.querySelector<HTMLElement>('[role=alert]');if(body&&!note){note=document.createElement('p');note.setAttribute('role','alert');body.prepend(note);}if(note)note.textContent=error;if(body)body.scrollTop=0;}return false;}}
const BOOST_UI={
 hint:{id:'hint',badge:'hint-count',pack:'3 подсказки хода',action:'Подсказать ход'},
 shuffle:{id:'shuffle',badge:'shuffle-count',pack:'3 перемешивания',action:'Перемешать'},
 tube:{id:'extra-tube',badge:'tube-count',pack:'3 колбы',action:'Добавить колбу'}
} as const;
// A player can still be in the middle of a replay after clearing the whole map.
function campaignEnd(){
 return state.completed.length>=campaign.length&&continuation(state)===undefined&&
  (!state.attempts[activeKey(state)]||won(attempt(state).board,goalFor(state)));
}
// Preserve paid victories until the player opens the first unfinished puzzle.
function afterVictory(){
 return state.attempts[activeKey(state)]&&won(attempt(state).board,goalFor(state))?continuation(state):undefined;
}
function paint(){
 const a=attempt(state),finished=won(a.board,goalFor(state))&&!scene.busy;
 document.body.classList.toggle('home',atHome);$('home').hidden=!atHome;$('home').inert=!atHome;$('app').inert=atHome;
 homeHero?.setActive(atHome&&![...blockers].some(x=>x!=='home')&&!document.hidden,reduced.matches);
 ambient.setActive(!document.hidden&&![...blockers].some(x=>x!=='home')&&!reduced.matches);
 $('app').setAttribute('aria-hidden',String(atHome));
 const complete=campaignEnd(),count=totalStars(state),perfect=count===campaign.length*3;
 const next=finished?afterVictory():undefined;
 const challenge=!complete&&(next===undefined?isHard(state.current,levelFor(state).version):isHard(next,mapLevel(state,next).version));
 $('home-star-bank').hidden=count===0;
 $('home-levels').hidden=complete;
 $('home-play').textContent=entryRequest!==undefined?'Подготавливаем…':complete?(perfect?'Выбрать уровень':'Добрать звёзды'):next!==undefined?`Играть · уровень ${stageNumber(next)}`:hasStarted()?'Продолжить':'Играть';
 $<HTMLButtonElement>('home-play').disabled=entryRequest!==undefined;$('home-play').setAttribute('aria-busy',String(entryRequest!==undefined));
 if(entryRequest===undefined)$('home-summary').textContent=complete?`Все ${campaign.length} уровней пройдены`:next!==undefined?`Пройдено ${state.completed.length} из ${campaign.length}`:hasStarted()?`Уровень ${stageNumber(state.current)}`:'Собери каждый цвет в свою колбу';
 const theme=themeFor(state.settings);document.body.dataset.theme=theme.id;
 document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content=theme.color;
 scene.reduced=reduced.matches;const known=knowledgeFor(state);scene.setKnowledge(known);touch.enabled=state.settings.haptics!==false;reward.setTotal(count,pendingStars?.before);
 $('coins').textContent=$('home-coins').textContent=String(state.wallet!.coins);
 const dead=!!stuck(),freeAdvice=levelFor(state).colors<=2||!!hintRoute.guide(a.board,goalFor(state)),ownedAdvice=hasHintCredit(state);
 paintBoost('hint',state.wallet!.hints,{hidden:dead||freeAdvice||ownedAdvice,price:!dead&&!freeAdvice&&!ownedAdvice,label:dead?'Помощь в тупике':freeAdvice?'Подсказать ход · бесплатно':ownedAdvice?'Повторить подсказку бесплатно':undefined});
 $<HTMLButtonElement>('wallet').disabled=$<HTMLButtonElement>('home-wallet').disabled=rewardBusy||interstitialBusy;
 const adsAllowed=!document.hidden&&![...blockers].some(b=>b!=='home'&&b!=='dialog');
 document.body.classList.toggle('with-banner',ads.native);
 ads.surface?.(theme.light&&!blockers.has('dialog'),theme.light);ads.banner(adsAllowed);
 $('star-capacity').textContent=`/ ${levels.length*3}`;
 $('hard-badge').hidden=!isHard(state.current,levelFor(state).version);$('home-challenge').hidden=!challenge;$('home-play').classList.toggle('hard-level',challenge);
 scene.lockedExtra=false;scene.goal=goalFor(state);scene.slots=displaySlots(state);scene.setBoard(a.board);scene.symbols=state.settings.symbols;scene.light=theme.light;audio.setEnabled(state.settings.sound);
 document.body.classList.toggle('packed-board',displaySlots(state)>=10);document.body.classList.toggle('pouring',scene.busy);document.body.classList.toggle('dense-board',displaySlots(state)>10);document.body.classList.toggle('goal-board',goalList(goalFor(state)).length>0);document.body.classList.toggle('light',theme.light);document.body.classList.toggle('finished',finished);
 $('level-title').innerHTML=`<span>Уровень</span> <strong>${stageNumber(state.current)}</strong>`;$('moves').textContent=`Ходов: ${playerMoves(a)}`;
 ($('undo') as HTMLButtonElement).disabled=playerMoves(a)===0||mixActive||scene.arranging;
 ($('hint') as HTMLButtonElement).disabled=scene.busy||scene.arranging||mixActive||searching||finished;
 const objective=goalFor(state);
 $('board').setAttribute('aria-label','Игровое поле'+goalList(objective).map(g=>` · большая колба: ${colourNames[g.color]} цвет`).join(''));
 $('objective').textContent='';
 $('objective').hidden=true;
 $('star-target').hidden=false;($('star-target') as HTMLButtonElement).disabled=scene.busy;
 renderPotentialStars($('pause-stars'),stars(activeKey(state),scoreMoves(a)));
 $('earned-stars').hidden=!finished;const earned=stars(activeKey(state),scoreMoves(a));if(!finished||!$('earned-stars').classList.contains('revealing-stars'))renderResultStars($('earned-stars'),earned);$('earned-stars').setAttribute('aria-label',`${earned} из 3 звёзд`);
 const extra=$('extra-tube');extra.hidden=levelFor(state).colors<=2;(extra as HTMLButtonElement).disabled=mixActive||scene.arranging||scene.busy||rewardBusy||!offerExtra(state)||finished;
 extra.title=extraCount(a)>=3?'Все 3 колбы уже добавлены':state.wallet!.tubes?'Добавить колбу':`Купить 3 колбы за ${ECONOMY.packPrice} монет`;
 paintBoost('tube',boostStock(state.wallet!,'tube'),{hidden:extraCount(a)>=3});paintBoost('shuffle',boostStock(state.wallet!,'shuffle'));
 $<HTMLButtonElement>('shuffle').disabled=mixActive||scene.arranging||scene.busy||rewardBusy||finished||!!assistWorker;
 $('continue').hidden=!finished;
 const noticeKey=dead?stallKey():undefined;
 if(!scene.busy&&!blockers.size&&!atHome&&noticeKey!==signaledStall){
  signaledStall=noticeKey;
  if(dead){
   scene.stallReaction();
   track('stall_detected',{status:moves(a.board,goalFor(state)).length?'unsolvable':'no_moves',reason:state.revision===hintRevision?'hint':'play'});
  }
 }
 $('rescue').hidden=!dead;$('notice-help').hidden=!dead;
 if(dead)$('notice-help').textContent=playerMoves(a)>0?'Помощь бесплатно':'Что делать?';
 $('notice').classList.toggle('is-stuck',dead);
 $('hint').classList.toggle('rescue-highlight',dead);
 $('continue').textContent=complete?'К уровням →':next!==undefined&&stageNumber(next)!==stageNumber(state.current)+1?`К уровню ${stageNumber(next)}`:'Дальше →';
 const starGoal=$('next-star-goal'),target=targets(activeKey(state));
 starGoal.hidden=!finished||earned===3;
 const scored=playerMoves(a),limit=(earned===1?target.two:target.three)-(a.setup??0);
 const moveWord=(n:number)=>n%100>=11&&n%100<=14?'ходов':n%10===1?'ход':n%10>=2&&n%10<=4?'хода':'ходов';
 starGoal.textContent=earned===3?'':`${scored} ${moveWord(scored)} · ${earned+1} ★ за ${limit} ${moveWord(limit)}`;
 $('finish-title').hidden=!finished;renderVictoryTitle($('finish-title'),complete?`${campaign.length} из ${campaign.length}`:earned===3?'Идеально!':'Получилось!');
 if(finished)message('');
 // Measure only after all layout classes, result controls and labels are final.
 syncField();
 const fieldHadFocus=fieldAccess.layer.contains(document.activeElement);
 fieldAccess.update(a.board,scene.goal,known,scene.positions(),!atHome&&!blockers.size&&!finished&&!locked);
 fieldAccess.selection(scene.selected);
 if(finished&&fieldHadFocus&&!atHome&&!blockers.size)$('continue').focus({preventScroll:true});
}
function paintBoost(kind:Boost,count:number,options:{hidden?:boolean;price?:boolean;label?:string}={}){
 const ui=BOOST_UI[kind],button=$(ui.id),badge=$(ui.badge),showPrice=count===0&&options.price!==false;
 badge.hidden=!!options.hidden;badge.classList.toggle('is-price',showPrice&&!badge.hidden);replaceChildren(badge);
 if(showPrice){const coin=document.createElement('i');coin.className='coin-icon';coin.setAttribute('aria-hidden','true');const price=document.createElement('strong');price.textContent=String(ECONOMY.packPrice);badge.append(coin,price);}
 else badge.textContent=String(count);
 const label=options.label??(options.hidden&&kind==='tube'?'Все 3 колбы уже добавлены':showPrice?`Купить ${ui.pack} за ${ECONOMY.packPrice} монет`:ui.action);
 button.setAttribute('aria-label',label);button.title=label;
}
function parkControls(){for(const id of ['menu','restart','star-target','rescue'])$('park').append($(id));}
let fieldTransition:Animation|undefined;
function easeField(from:number,duration:number){
 fieldTransition?.cancel();if(!reduced.matches)fieldTransition=$('board').animate([{opacity:from},{opacity:1}],{duration,easing:'ease-out'});
}
function close(){if(interstitialBusy)return;cancelRecovery?.();if(rewardBusy){void rewarded.cancel().catch(()=>{});return;}if(locked)return;const resumeField=!atHome&&dialog.classList.contains('compact-pause');cancelAssist();dialog.close();parkControls();block('dialog',false);checkPosition();message(guidance());if(resumeField)easeField(.78,150);}
let panelBack:(()=>void)|undefined;
function dismissPanel(){if(rewardBusy||interstitialBusy||locked||!panelBack)close();else panelBack();}
let opener:DOMRect|undefined;
const uiClicks=new WeakSet<Event>();
function enterPanel(origin:DOMRect|undefined,duration:number,pack=false){
 content.getAnimations?.().forEach(a=>a.cancel());if(reduced.matches)return;
 const r=content.getBoundingClientRect(),limit=(n:number)=>Math.max(-18,Math.min(18,n*.14));
 const x=origin?limit(origin.x+origin.width/2-r.x-r.width/2):0;
 const y=origin?limit(origin.y+origin.height/2-r.y-r.height/2):8;
 const frames:Keyframe[]=[{opacity:pack?0:.45,transform:`translate(${x}px,${y}px)`},{opacity:1,transform:'none'}];
 if(pack)frames.splice(1,0,{opacity:1,transform:'translateY(-2px)',offset:.74});
 content.animate(frames,{duration,easing:'cubic-bezier(.2,.75,.25,1)'});
}
function modal(title:string,description:string,buttons:{label:string;action:()=>void;primary?:boolean}[],back?:()=>void){
 panelBack=back;entryRequest=undefined;pendingNext=undefined;
 block('dialog',true);parkControls();replaceChildren(content);dialog.classList.remove('compact-pause','pack-dialog','rescue-dialog','game-pause');
 const header=document.createElement('header');header.className='dialog-header';
 const h=document.createElement('h2');h.textContent=title;h.tabIndex=-1;header.append(h);
 const x=document.createElement('button');x.className='dialog-close gel-button';x.textContent=back?'‹':'×';x.setAttribute('aria-label',back?'Назад':'Закрыть');x.onclick=dismissPanel;x.hidden=locked;header.append(x);
 const body=document.createElement('div');body.className='dialog-body';
 if(description){const p=document.createElement('p');p.textContent=description;body.append(p);}
 const footer=document.createElement('footer');footer.className='dialog-actions';
 for(const item of buttons){const b=document.createElement('button');b.textContent=item.label;b.className=item.primary?'primary gel-button gel-primary':'gel-button';b.onclick=item.action;footer.append(b);}
 content.append(header,body,footer);footer.hidden=!buttons.length;if(!dialog.open)dialog.showModal();h.focus({preventScroll:true});enterPanel(opener,180);return body;
}
function completeEntry(){
 if(entryRequest===undefined||!scene.ready||document.hidden||[...blockers].some(b=>b!=='home'))return false;
 const reason=entryRequest;entryRequest=undefined;
 if(reason==='home_next')resumeGame();else activateGame(reason);
 return true;
}
function activateGame(reason='resume'){
 if(!scene.ready){entryRequest=reason;atHome=true;dialog.close();parkControls();blockers.delete('dialog');block('home',true);return;}
 hideOrderNotice($('home-order-note'));
 entryRequest=undefined;atHome=false;dialog.close();parkControls();blockers.delete('dialog');blockers.delete('home');
 audio.block(blockers.size>0);paint();scene.reveal();analytics.boot('board');checkPosition();message(guidance());$('settings').focus({preventScroll:true});$('hard-badge').classList.remove('challenge-enter');if(isHard(state.current,levelFor(state).version)){void $('hard-badge').offsetWidth;$('hard-badge').classList.add('challenge-enter');}syncLoop();syncActive();if(stageNumber(state.current)>2)ads.prepare();
 // Repainting the same attempt after help is not a new session or a resume.
 if(reason!=='assist'){
  const event=attemptEntries.opened(state);
  resumedAwaitingMove=event==='level_resume'&&playerDidMove(attempt(state));
  if(event)track(event,{reason});
 }
}
function resumeGame(){
 if(!atHome||locked||dialog.open||entryRequest!==undefined)return;
 if(campaignEnd()){menu();return;}
 const next=afterVictory();
 if(next!==undefined){
  if(!scene.ready||document.hidden||[...blockers].some(b=>b!=='home')){
   entryRequest='home_next';paint();return;
  }
  // No startup ad or duplicate request after a killed interstitial.
  const source=state,transition_id=newId();
  track('next_input',{transition_id,reason:'home_next'});
  track('next_tap',{transition_id,reason:'home_next'});
  const opened=switchLevel(next,'home_next');
  track('next_decision',{transition_id,reason:opened?'home_direct':'save_error'},source.current,source);
  if(opened)track('next_open',{transition_id,source_stage:stageNumber(source.current),destination:String(stageNumber(next))});
  return;
 }
 analytics.boot('play');
 // Persist the first start too, so returning without moves still says Continue.
 if(!state.attempts[activeKey(state)]&&!commit(seededRestart(state)))return;
 activateGame();
}
function showHome(){
 if(locked)return;entryRequest=undefined;pendingNext=undefined;
 track('level_leave',{reason:'home'});measureActive();activeMs=0;atHome=true;dialog.close();parkControls();blockers.delete('dialog');block('home',true);message(guidance());$('home-play').focus({preventScroll:true});
}
function switchLevel(index:number,reason='select'){
 if(locked||index<0||index>=levels.length)return;pendingNext=undefined;
 if(atHome)analytics.boot('play');
 const source=state;
 measureActive();interrupt();
 if(!commit(enterLevel(source,index))){syncActive();return false;}
 if(!atHome)track('level_leave',{reason},source.current,source);
 activeMs=0;hintRoute.clear();activateGame(reason);
 if(reason==='next'&&!atHome)easeField(.42,160);
 return true;
}
function restart(){pendingNext=undefined;const n=seededRestart(state);if(commit(n)){track('level_restart');measureActive();activeMs=0;interrupt();hintRoute.clear();activateGame('restart');message(guidance());}}
function drainQueue(){
 if(!pending.count)return;
 const m=pending.take(attempt(state).board,goalFor(state));
 if(!m){clearIntent();message('Поле изменилось. Выбери ход заново');return;}
 accept(m,true);
}
function accept(m:Move,acknowledged=false){
 if(locked||blockers.size)return;
 cancelSearch();const before=attempt(state).board,beforeStars=totalStars(state),beforeRules=goalFor(state),beforeKnowledge=knowledgeFor(state);const first=!state.completed.includes(levelFor(state).id),next=moved(state,m);
 if(won(attempt(next).board,goalFor(next))&&!next.completed.includes(levels[next.current].id))next.completed.push(levels[next.current].id);
 const beforeCoins=state.wallet!.coins;
 const tip=hintRoute.guide(before,beforeRules);
 const followedTip=!acknowledged&&tip?.from===m.from&&tip.to===m.to;
 const followed=followedTip||scene.hintMove?.from===m.from&&scene.hintMove.to===m.to;
 const firstMove=!playerDidMove(attempt(state)),firstColor=!!attempt(next).madeColor&&!attempt(state).madeColor;
 if(!commit(next)){stopRecoveryGuide();clearIntent();fieldAccess.selection(null);paint();return;}
 analytics.boot('move');
 if(followed){hintRevision=state.revision;track('hint_applied',{reason:followedTip?'recovery_follow':hintSource});}
 if(resumedAwaitingMove&&!firstMove)track('attempt_resume_move',{reason:followed?'hint':'manual'});
 resumedAwaitingMove=false;
 fieldAccess.announce(`Ход ${playerMoves(attempt(state))}: из колбы ${m.from+1} в колбу ${m.to+1}.${won(attempt(state).board,goalFor(state))?' Уровень пройден.':''}`);
 if(firstMove)track('attempt_first_move',{reason:followed?'hint':'manual'});
 if(firstColor)track('attempt_first_color',{reason:followed?'hint':'manual'});
 pendingCoins=state.wallet!.coins-beforeCoins;if(pendingCoins)track('coins_earned',{reason:'stars',amount:pendingCoins,balance:state.wallet!.coins});
 if(won(attempt(state).board,goalFor(state))){
  track('level_complete',{first,stars:stars(activeKey(state),scoreMoves(attempt(state)))});
  for(const milestone of tutorialMilestones(state,first))track(milestone);
 }
 hintRoute.accepted(before,m,beforeRules);checkPosition();
 // A third selection may already have arrived while the first pour was in flight.
 if(!acknowledged)clearIntent();
 lastMove=m;kind='pour';pendingReveal=(knowledgeFor(next)?.known.length??0)>(beforeKnowledge?.known.length??0);pendingIce=!iceOpen(beforeRules)&&iceOpen(goalFor(next))?iceIndex(goalFor(next))!:null;scene.iceHeld=pendingIce;newColor=!sealedTube(before,m.from,goalFor(state))&&sealedTube(attempt(next).board,m.to,goalFor(state));
 if(won(attempt(next).board,goalFor(next)))pendingStars={before:beforeStars,total:totalStars(next),earned:stars(activeKey(next),scoreMoves(attempt(next)))};
 if(!acknowledged){audio.accept();haptic('accept');}scene.setBoard(attempt(state).board);scene.animate(before,m,state.settings.fast,beforeKnowledge);paint();message(pending.count||scene.selected!==null?guidance():'');
}
scene.onTap=(i)=>{
 if(locked||blockers.size||mixActive||scene.arranging||won(attempt(state).board,goalFor(state)))return;
 if(i!==null){analytics.boot('tap');recoveryNotice='';}
 if(searching){cancelSearch();paint();checkPosition();}audio.prime();
 const current={board:attempt(state).board,rules:goalFor(state)};
 const tip=hintRoute.guide(current.board,current.rules,true);
 // Give the player the board back immediately on a different choice, background
 // tap or early input. Never label an already queued move as following a tip.
 if(tip&&(scene.busy||i!==(scene.selected===null?tip.from:tip.to))){
  stopRecoveryGuide();paint();
 }
 if(i===null){if(scene.selected!==null||pending.count)haptic();clearIntent();message(guidance());return;}
 const {board,rules}=pending.projected??current;
 if(i>=board.length)return;
 // No speculative input beyond victory, a full queue or a concealed reveal.
 // A tap here must never cancel the already acknowledged pair.
 if(pending.count&&(pending.full||won(board,rules)||hasUnknown(knowledgeFor(state)))){
  message(guidance());return;
 }
 if(scene.frozen(i)){scene.reject(i);audio.reject();haptic('land');message(scene.iceHeld===i?'Сейчас лёд расколется':'Собери колбу одного цвета, и лёд растает');return;}
 if(scene.selected===i){clearSelection();audio.tap();haptic();message(guidance());return;}
 if(scene.selected!==null){
  const m=moveFor(board,scene.selected,i,rules);
  if(m){
   if(!scene.busy){accept(m);return;}
   if(pending.enqueue(current,m)){
    clearSelection();audio.accept();haptic('accept');message(guidance());
   }
   return;
  }
 }
 scene.hintMove=null;
 const receiver=goalAt(rules,i);
 if(receiver){
  scene.reject(i);audio.reject();haptic('ui');
  const text=board[i].length>=receiver.capacity?'Большая колба уже полна':scene.selected===null?'В большую колбу можно только наливать':`Сюда нужен ${colourNames[receiver.color]} цвет`;
  message({...fieldGuide(state,scene.selected),text});return;
 }
 if(board[i].length){const key=activeKey(state),id=String(attempt(state).startedAtRevision??'legacy');
  if(!playerDidMove(attempt(state))){try{const mark='water-select:'+key;if(localStorage.getItem(mark)!==id){localStorage.setItem(mark,id);track('attempt_first_select');}}catch{/* Optional measurement. */}}
  const previous=scene.selected;scene.selected=i;audio.tap();haptic();message(guidance(previous));}
 else{scene.selected=null;scene.reject(i);audio.reject();haptic('ui');message({...fieldGuide(state,null),text:'Сначала выбери цветную колбу'});}
};
scene.onPour=(remainingMs,fill,endFill)=>{if(lastMove&&kind==='pour')audio.pour(remainingMs,lastMove.amount,fill,endFill,isMini(goalFor(state),lastMove.from));};
scene.onReceive=()=>{
 if(kind==='undo')return;
 if(pendingReveal&&lastMove){scene.land(lastMove.from,1);if(!newColor&&pendingIce===null){audio.reveal();haptic('reveal');}}pendingReveal=false;
 if(pendingIce!==null){scene.thaw(pendingIce);audio.ice();}
 if(!lastMove||!newColor){if(pendingIce!==null)haptic('ice');pendingIce=null;return;}
 scene.celebrate(lastMove.to);pendingIce=null;
 if(!won(attempt(state).board,goalFor(state)))audio.finish(false);else audio.fill();
};
scene.onSeal=()=>{if(!blockers.size&&!won(attempt(state).board,goalFor(state)))audio.seal();};
scene.onPhase=(phase,heavy)=>{
 // The last fill and first cork are the two tactile beats for the entire win.
 if(phase!==0&&won(attempt(state).board,goalFor(state)))return;
 haptic(phase===0&&pendingIce!==null?'ice':phase===0?'color':phase===1?'colorRise':'colorSeal',heavy);
};
scene.onFinale=(order,heavy)=>{audio.seal();if(order===0)haptic('victory',heavy);};
scene.onComplete=()=>{
 const board=attempt(state).board;
 if(kind==='undo'){audio.land();paint();message(guidance());drainQueue();return;}
 if(won(board,goalFor(state))){
  if(lastMove)scene.celebrate(lastMove.to,true);audio.finish(true);paint();
  if(pendingStars){const presentation=pendingStars;pendingStars=undefined;reward.run({...presentation,reduced:reduced.matches});coinReward.run(pendingCoins,reduced.matches);pendingCoins=0;}
  return;
 }
 if(!newColor){audio.land();haptic('land');}
 paint();message(guidance());
 const tip=hintRoute.guide(board,goalFor(state));
 if(tip&&!pending.count)fieldAccess.announce(`Перелей из колбы ${tip.from+1} в колбу ${tip.to+1}.`);
 drainQueue();
};
function undo(){
 pendingNext=undefined;
 const a=attempt(state),m=lastItem(a.history);if(playerMoves(a)===0)return;
 if(lastItem(a.shuffles)?.at===a.history.length){interrupt();if(commit(undone(state))){hintRoute.clear();scene.reveal();paint();checkPosition();message(guidance());audio.undo();}return;}if(!m)return;const before=a.board,beforeKnowledge=knowledgeFor(state);
 interrupt();if(commit(undone(state))){fieldAccess.announce('Ход отменён.');track('undo');hintRoute.clear();kind='undo';lastMove=null;scene.setBoard(attempt(state).board);
  if(goalAt(goalFor(state),m.to)){scene.land(m.from,m.amount);scene.land(m.to,m.amount);}else scene.animate(before,{from:m.to,to:m.from,amount:m.amount,color:m.color},true,beforeKnowledge);
  audio.undo();paint();checkPosition();message(guidance());}
}
$('undo').onclick=undo;
function askRestart(){if(stuck()){restart();return;}
 const fromPause=dialog.open&&dialog.classList.contains('compact-pause'),added=extraCount(attempt(state));
 modal('Начать заново?',added?'Ходы будут сброшены. Добавленные колбы останутся.':'Ходы будут сброшены.',[
  {label:fromPause?'Назад в паузу':'Продолжить игру',primary:true,action:fromPause?settings:close},
  {label:'Начать заново',action:restart}
 ],fromPause?settings:undefined);
}
$('restart').onclick=askRestart;
$('continue').onclick=()=>{void continueAfterWin();};
/** A dismissed SDK screen and a resumed WebView are independent events, in either order. */
function completePendingNext(){
 const request=pendingNext;
 if(!request||!request.ready||interstitialBusy||rewardBusy||locked||atHome||document.hidden||blockers.size)return;
 if(activeKey(state)!==request.key||!won(attempt(state).board,goalFor(state))){pendingNext=undefined;return;}
 // Consume before navigation: duplicate lifecycle events must never advance a second level.
 pendingNext=undefined;
 const opened=request.next===undefined?(menu(),dialog.open):switchLevel(request.next,'next');
 if(opened)track('next_open',{transition_id:request.id,source_stage:request.source,destination:request.next===undefined?'map':String(stageNumber(request.next))});
}
async function continueAfterWin(){
 const id=pendingNext?.id??newId();
 track('next_input',{transition_id:id});
 const reason=pendingNext?'pending':interstitialBusy||rewardBusy?'ad':locked?'storage':blockers.size?'blocked':!won(attempt(state).board,goalFor(state))?'unfinished':'';
 if(reason){track('next_decision',{transition_id:id,reason});if(pendingNext)completePendingNext();return;}
 const index=state.current,next=continuation(state),key=activeKey(state,index),now=Date.now();
 track('next_tap',{transition_id:id});
 const tutorialDone=levels.slice(0,2).every(l=>state.completed.includes(l.id));
 let after=state.wallet!.adAfter??0,attemptAfter=state.wallet!.adAttemptAfter??0;
 if(after>now+60000||attemptAfter>now+60000){const n=cloneData(state);n.wallet!.adAfter=after=Math.min(after,now+60000);n.wallet!.adAttemptAfter=attemptAfter=Math.min(attemptAfter,now+60000);n.revision++;if(!commit(n)){track('next_decision',{transition_id:id,reason:'save_error'});return;}}
 const showAd=ads.native&&stageNumber(index)>=5&&tutorialDone&&now>=after&&now>=attemptAfter;
 if(showAd){const n=cloneData(state);n.wallet!.adAttemptAfter=now+60000;n.revision++;if(!commit(n)){track('next_decision',{transition_id:id,reason:'save_error'});return;}}
 track('next_decision',{transition_id:id,reason:showAd?'show_ad':'direct'});
 const request={id,source:stageNumber(index),key,next,ready:!showAd};pendingNext=request;
 if(showAd){
  interstitialBusy=true;block('interstitial',true);track('interstitial_request',{transition_id:id});
  try{const r=await ads.show();track('interstitial_result',{status:r.status,transition_id:id},index);if(r.status==='shown'||r.status==='returned'){const n=cloneData(state);n.wallet!.adAfter=Date.now()+60000;n.revision++;commit(n);}}
  catch{track('interstitial_result',{status:'failed',transition_id:id},index);}
  finally{if(pendingNext===request)request.ready=true;interstitialBusy=false;block('interstitial',false);}
 }
 completePendingNext();
}

function pointAtHint(m:Move,source:NonNullable<typeof hintSource>){
 clearIntent();hintSource=source;scene.selected=m.from;scene.hintMove=m;audio.hint();message(guidance());
 fieldAccess.announce(`Перелей из колбы ${m.from+1} в колбу ${m.to+1}.`);
}

/** The saved advice is a purchase receipt, not a proof. Only a replayed winning
 * route may charge the wallet or select the next tube, including on hidden boards. */
function showVerifiedHint(){
 const m=hintRoute.get(attempt(state).board,goalFor(state));
 if(!m)return false;
 const follow=!!hintRoute.guide(attempt(state).board,goalFor(state));
 const free=follow||levelFor(state).colors<=2,owned=hasHintCredit(state);
 const next=ownHint(state,adviceKey(state),m,free);
 if(!next){track('hint_result',{status:'NO_STOCK'});hintShop();return true;}
 const spent=state.wallet!.hints-next.wallet!.hints;
 if(next!==state&&!commit(next)){track('hint_result',{status:'SAVE_ERROR'});return true;}
 if(spent)track('hint_spent',{amount:spent,balance:state.wallet!.coins,hints:state.wallet!.hints});
 const reason=follow?'recovery_follow':free?'free':owned?'repeat':'spent';
 paint();track('hint_result',{status:'FOUND',reason});
 pointAtHint(m,reason);return true;
}
function requestHint(){
 if(scene.busy||scene.arranging||mixActive||searching||blockers.size||locked||won(attempt(state).board,goalFor(state)))return;
 audio.prime();track('hint_request');
 if(stuck()){track('hint_result',{status:'UNSOLVABLE'});help();return;}
 if(showVerifiedHint())return;
 // No hidden colour or predicted pour length is shown. The worker may inspect
 // the actual board to prove the route, but the UI only points at two tubes.
 cancelSearch();cancelStall();
 const id=++requestId,revision=state.revision,key=activeKey(state);
 searching=true;paint();message('Ищу продолжение…');
 const failed=(status='ERROR')=>{
  if(id!==requestId)return;
  cancelSearch();paint();track('hint_result',{status});
  message(status==='UNKNOWN'?'Решение пока не найдено. Подсказка сохранена.':'Подсказка недоступна. Можно продолжить или отменить ход.');
  checkPosition();
 };
 try{
  worker=new SolverWorker();
  worker.onmessage=(event:MessageEvent<{result:Result;revision:number;requestId:number}>)=>{
   if(id!==requestId)return;
   if(event.data?.requestId!==id||event.data.revision!==revision||state.revision!==revision||activeKey(state)!==key||blockers.size){
    cancelSearch();paint();message(guidance());checkPosition();track('hint_result',{status:'STALE'});return;
   }
   const result=event.data.result;
   if(result?.status==='UNSOLVABLE'){
    cancelSearch();track('hint_result',{status:'UNSOLVABLE'});deadRevision=state.revision;paint();help();return;
   }
   if(result?.status!=='FOUND'||!Array.isArray(result.path)||!result.path.length||
      !hintRoute.set(attempt(state).board,goalFor(state),result.path)){failed('UNKNOWN');return;}
   cancelSearch();paint();showVerifiedHint();
  };
  worker.onerror=e=>{e.preventDefault();failed();};
  worker.onmessageerror=()=>failed();
  searchTimer=window.setTimeout(()=>failed('TIMEOUT'),4500);
  worker.postMessage({board:attempt(state).board,goal:goalFor(state),revision,requestId:id,level:key,extra:extraCount(attempt(state))});
 }catch{failed();}
}
$('hint').onclick=requestHint;
const ackInFlight=new Set<string>();
function acknowledge(token:string){
 if(ackInFlight.has(token))return;
 ackInFlight.add(token);
 // Never overlap unresolved RPCs. Retry only an explicit rejection and only
 // while the exact token is still present in the authoritative save.
 const send=async(attempt:number)=>{
  if(!locked&&!rewardsDisposed&&state.wallet!.receipts.includes(token)){
   try{await rewarded.ack(token);}
   catch{if(attempt<2){setTimeout(()=>{void send(attempt+1);},1000<<attempt);return;}}
  }
  ackInFlight.delete(token);
 };
 void send(0);
}
function applyReceipt(receipt:Receipt){
 if(locked)return 'retry';
 const effect=reconcileReceipt(state,receipt);
 if(!effect)return 'unsupported';
 if(effect.state!==state&&!commit(effect.state))return 'retry';
 if(effect.granted==='coins')track('reward_granted',{reason:'coins',amount:ECONOMY.adCoins,balance:state.wallet!.coins});
 else if(effect.granted){const l=levelByKey(effect.granted)!;track('reward_granted',{level:effect.granted},levels.findIndex(v=>v.id===l.id));}
 if(pendingReceipt?.token===receipt.token)pendingReceipt=undefined;
 acknowledge(receipt.token);return 'saved';
}
function askExtra(){
 if(locked||scene.busy||scene.arranging||mixActive||rewardBusy||!offerExtra(state)||won(attempt(state).board,goalFor(state)))return;
 if(!state.wallet!.tubes){offerPack('tube');return;}
 const before=scene.positions().map(r=>({...r})),spent=spendBoost(state,'tube');
 if(spent&&commit(grantExtra(spent,activeKey(state),extraCount(attempt(state))+1))){track('boost_spent',{reason:'tube',amount:1});finishTube(before);}
}
$('extra-tube').onclick=askExtra;
$('star-target').onclick=()=>{
 const t=targets(activeKey(state)),offset=attempt(state).setup??0;
 const body=modal('Звёзды за уровень','',[{label:'Понятно',primary:true,action:settings}],settings);
 const rules=document.createElement('dl');rules.className='star-rules';
 for(const [rating,rule]of [['★★★',`До ${t.three-offset} ходов`],['★★',`До ${t.two-offset} ходов`],['★','Пройти уровень']]){
  const mark=document.createElement('dt'),label=document.createElement('dd');mark.textContent=rating;label.textContent=rule;rules.append(mark,label);
 }
 body.append(rules);
};
function deliverReceipts(receipts:Receipt[]){
 if(locked||rewardsDisposed)return;
 const before=state;
 for(const r of receipts){
  if(applyReceipt(r)==='retry'){
   if(r.level.startsWith('coins:'))pendingReceipt=r;
   break;
  }
 }
 if(state===before||locked)return;
 paint();
 // Keep an already open offer honest when a late earned callback arrives.
 // Do not reopen a dialog after the player has returned to the board.
 const offer=content.querySelector('.coin-offer, .coin-result');
 const gained=state.wallet!.coins-before.wallet!.coins;
 if(offer&&dialog.open&&!rewardBusy&&gained>0){
  coinShop(`+${gained} монет начислено.`);
 }
}
async function recoverRewards(){
 if(locked||rewardBusy||recoveringRewards)return;
 recoveringRewards=true;
 try{deliverReceipts(await rewarded.pending());}
 catch{/* The journal remains authoritative; the next foreground retries. */}
 finally{recoveringRewards=false;}

}

function rescueOptions(){
 return (['shuffle','tube'] as const).filter(kind=>{const b=$<HTMLButtonElement>(BOOST_UI[kind].id);return !b.disabled&&!b.hidden;}).sort((a,b)=>Number(boostStock(state.wallet!,b)>0)-Number(boostStock(state.wallet!,a)>0));
}
function restorePosition(plan:RecoveryPlan){
 const next=applyRecovery(state,plan);
 if(!next||!plan.path.length){
  track('recovery_result',{status:'STALE'});close();message('Поле изменилось. Нажми помощь ещё раз.');return;
 }
 // One write for the rollback and its complimentary hint. No recharge,
 // no replay of victory effects and no synthetic taps on Undo.
 const saved=ownHint(next,adviceKey(next),plan.path[0],true);
 if(!saved||!commit(saved)){
  track('recovery_result',{status:'SAVE_ERROR'});
  if(!locked){close();message('Не удалось сохранить. Ходы на месте.',true);}
  return;
 }
 deadRevision=null;hintRoute.set(attempt(state).board,goalFor(state),plan.path,levelFor(state).hidden?0:plan.followUps);
 activateGame('assist');audio.undo();pointAtHint(plan.path[0],'recovery');
 track('recovery_result',{status:'RESTORED',amount:plan.steps});
}
function help(){
 if(!stuck()||locked)return;
 const a=attempt(state),canUndo=playerMoves(a)>0,revision=state.revision;
 const buttons:{label:string;action:()=>void;primary?:boolean}[]=[];
 let plan:RecoveryPlan|null=null;
 if(canUndo)buttons.push({label:'Ищу выход…',primary:true,action:()=>{
  if(!body.isConnected||!dialog.open||locked||document.hidden||[...blockers].some(b=>b!=='dialog'))return;
  if(revision!==state.revision||!stuck()){
   track('recovery_result',{status:'STALE'});close();message('Поле изменилось. Нажми помощь ещё раз.');return;
  }
  if(plan)restorePosition(plan);
  else{activateGame('assist');undo();}
 }});
 for(const kind of rescueOptions()){
  const stock=boostStock(state.wallet!,kind),ui=BOOST_UI[kind];
  buttons.push({label:stock?`${ui.action} · осталось ${stock}`:`${ui.pack} · ${ECONOMY.packPrice} монет`,action:kind==='shuffle'?askShuffle:askExtra});
 }
 buttons.push({label:'Заново',action:askRestart,primary:!canUndo});
 const body=modal('Помощь в тупике',canUndo?'Проверяю, сколько ходов нужно отменить.':'Попробуй другую раскладку или начни заново.',buttons);
 dialog.classList.add('rescue-dialog');message(guidance());
 if(!canUndo)return;
 const primary=content.querySelector<HTMLButtonElement>('.dialog-actions .primary')!,text=body.querySelector('p')!;
 primary.disabled=true;
 let task:Worker|undefined,timer:number|undefined;
 const cancel=()=>{
  if(cancelRecovery!==cancel)return;
  clearTimeout(timer);task?.terminate();cancelRecovery=undefined;
  primary.disabled=false;primary.textContent='Отменить ход';
  text.textContent='Можно бесплатно отменить последний ход.';
 };
 cancelRecovery=cancel;
 const finish=(result:RecoveryPlan|null,status='NO_PLAN')=>{
  if(cancelRecovery!==cancel)return;
  cancel();
  if(!dialog.open||!body.isConnected)return;
  if(revision!==state.revision){track('recovery_result',{status:'STALE'});return;}
  // Verify the complete path before promising a free return. The tap checks it again.
  if(!result||!applyRecovery(state,result)){
   track('recovery_result',{status});return;
  }
  plan=result;
  const n=plan.steps,word=n%100>=11&&n%100<=14?'ходов':n%10===1?'ход':n%10>=2&&n%10<=4?'хода':'ходов';
  text.textContent=`Отменим ${n} ${word} и покажем, куда перелить.`;
  primary.textContent='Вернуться бесплатно';
  track('recovery_offer',{amount:n});
 };
 try{
  task=new RecoveryWorker();
  task.onmessage=({data})=>finish(data);
  task.onmessageerror=()=>finish(null,'ERROR');
  task.onerror=e=>{e.preventDefault();finish(null,'ERROR');};
  timer=window.setTimeout(()=>finish(null,'TIMEOUT'),4000);
  task.postMessage({current:state.current,revision,attempts:{[activeKey(state)]:a}});
 }catch{finish(null,'ERROR');}
}
$('rescue').onclick=$('notice-help').onclick=help;
function menu(){
 const completed=new Set(state.completed),complete=campaignEnd();
 const improve=complete?campaign.find(i=>earnedStars(state,i,completed)<3):undefined;
 const focus=improve??(atHome?afterVictory():undefined)??state.current;
 const summary=complete?`Собрано звёзд: ${totalStars(state)} из ${levels.length*3}`:`Пройдено ${completed.size} из ${levels.length}`;
 const body=modal('Уровни',summary,[{label:atHome||complete?'В главное меню':'Продолжить игру',action:!atHome&&complete?showHome:close}]);
 body.classList.add('campaign-map');
 const pageSize=50,pages=Math.ceil(campaign.length/pageSize);
 const nav=document.createElement('div'),jump=document.createElement('select');
 nav.className='map-pages';nav.setAttribute('role','group');nav.setAttribute('aria-label','Страницы уровней');
 function arrow(label:string,glyph:string){
  const button=document.createElement('button');
  button.type='button';button.textContent=glyph;button.setAttribute('aria-label',label);
  return button;
 }
 const previous=arrow('Предыдущие 50 уровней','‹'),next=arrow('Следующие 50 уровней','›');
 jump.setAttribute('aria-label','Диапазон уровней');
 for(let j=0;j<pages;j++){
  const range=(j*pageSize+1)+'–'+Math.min((j+1)*pageSize,campaign.length);
  jump.add(new Option(range,String(j)));
 }
 const scroll=document.createElement('div'),grid=document.createElement('div');
 scroll.className='map-scroll';grid.className='levels';grid.setAttribute('role','group');
 nav.append(previous,jump,next);scroll.append(grid);body.append(nav,scroll);
 let page=Math.floor((stageNumber(focus)-1)/pageSize);
 function renderPage(){
  replaceChildren(grid);jump.value=String(page);
  previous.disabled=page===0;next.disabled=page===pages-1;
  grid.setAttribute('aria-label','Уровни '+jump.options[page].text);
  campaign.slice(page*pageSize,(page+1)*pageSize).forEach(i=>{
   const l=mapLevel(state,i),b=document.createElement('button'),done=completed.has(l.id);
   const current=i===focus,available=levelAvailable(state,i),hard=available&&isHard(i,l.version);
   b.type='button';b.dataset.level=l.id;b.disabled=!available;
   b.classList.add('gel-button');b.classList.toggle('completed',done);b.textContent=String(stageNumber(i));
   if(current){b.classList.add('gel-primary');b.setAttribute('aria-current','step');}
   const title=['Уровень '+stageNumber(i)];
   if(hard)title.push('сложный');
   if(l.goals)title.push('две большие колбы');else if(l.goal)title.push('большая бутылка');
   if(l.mini!==undefined)title.push('мини-колба');
   if(l.ice!==undefined)title.push('лёд');
   if(l.hidden)title.push('скрытые слои');
   function badge(name:string,text:string){
    const label=document.createElement('small');label.className=name;label.textContent=text;b.append(label);
    return label;
   }
   if(hard)badge('level-hard','Сложный');
   if(done){
    const earned=earnedStars(state,i,completed),mark=badge('level-stars','');
    title.push('пройден',earned+' из 3 звёзд');
    mark.setAttribute('aria-hidden','true');
    for(let k=0;k<3;k++){
     const star=document.createElement('span');star.className='map-star';star.dataset.filled=String(k<earned);
     star.textContent=k<earned?'★':'☆';mark.append(star);
    }
   }else if(current)badge('map-current','Текущий');
   else if(!available)title.push('закрыт');
   b.setAttribute('aria-label',title.join(', '));b.onclick=()=>switchLevel(i);grid.append(b);
  });
  const current=grid.querySelector<HTMLElement>('[aria-current="step"]');
  scroll.scrollTop=current?current.offsetTop-(scroll.clientHeight-current.offsetHeight)/2:0;
 }
 function turn(delta:number){
  if(page+delta<0||page+delta>=pages)return;
  page+=delta;renderPage();
  if(previous.disabled||next.disabled)jump.focus({preventScroll:true});
 }
 previous.onclick=()=>turn(-1);next.onclick=()=>turn(1);
 jump.onchange=()=>{page=Number(jump.value);renderPage();};
 grid.onkeydown=event=>{
  if(!(event.target instanceof HTMLButtonElement)||event.altKey||event.ctrlKey||event.metaKey)return;
  const buttons=Array.from(grid.querySelectorAll('button'));
  const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const index=buttons.indexOf(event.target);
  const shifts:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns};
  let target:HTMLButtonElement|undefined;
  if(event.key==='Home')target=buttons.find(b=>!b.disabled);
  else if(event.key==='End')target=buttons.reverse().find(b=>!b.disabled);
  else if(event.key==='PageUp'||event.key==='PageDown'){
   turn(event.key==='PageUp'?-1:1);
   target=grid.querySelector<HTMLButtonElement>('button:enabled')??undefined;
   if(!target)jump.focus({preventScroll:true});
  }else if(event.key in shifts)target=buttons[index+shifts[event.key]];
  else return;
  event.preventDefault();
  if(target&&!target.disabled)target.focus();
 };
 renderPage();
 if(complete)grid.querySelector<HTMLElement>('[aria-current=step]')?.focus({preventScroll:true});
}
$('menu').onclick=showHome;
$('home-play').onclick=resumeGame;
$('home-levels').onclick=menu;
$('home-settings').onclick=settings;
function settings(){
 if(atHome){preferences();return;}
 const body=modal('Пауза','',[]);dialog.classList.add('compact-pause','game-pause');
 const stage=document.createElement('div');stage.className='pause-stage';stage.textContent=`Уровень ${stageNumber(state.current)}`;body.append(stage);
 const resume=document.createElement('button');resume.className='gel-button gel-primary pause-resume';resume.textContent='Продолжить';resume.onclick=close;body.append(resume);
 const a=attempt(state),key=activeKey(state),rating=stars(key,scoreMoves(a)),t=targets(key);
 const limit=(rating===3?t.three:t.two)-(a.setup??0);
 const goal=rating===1?'Пройти уровень':`До ${limit} ходов`;
 const progress=`${goal} · сделано ${playerMoves(a)}`;
 $('pause-progress').textContent=progress;
 $('star-target').setAttribute('aria-label',`Условия звёзд · ${rating} из 3 · ${progress}`);
 const actions=document.createElement('div');actions.className='pause-actions';
 for(const id of ['restart','menu','star-target','rescue'])actions.append($(id));body.append(actions);
 const options=document.createElement('button');options.className='pause-preferences';options.textContent='Настройки';options.onclick=preferences;body.append(options);
}
function preferences(){
 const body=modal('Настройки','',[],atHome?undefined:settings);dialog.classList.add('compact-pause');
 for(const [key,label]of Object.entries({sound:'Звуки',haptics:'Вибрация',fast:'Быстрое переливание',symbols:'Символы на цветах'})){
  const row=document.createElement('label');row.className='setting';const text=document.createElement('span');text.textContent=label;const input=document.createElement('input');input.type='checkbox';input.setAttribute('role','switch');input.checked=state.settings[key as keyof typeof state.settings]!==false;
  input.onchange=()=>{const n=cloneData(state);n.settings[key as 'sound'|'haptics'|'fast'|'symbols']=input.checked;if(commit(n)){paint();audio.ui();haptic('ui');}else input.checked=!input.checked;};row.append(text,input);body.append(row);
 }
 const themes=document.createElement('fieldset');themes.className='theme-picker';const legend=document.createElement('legend');legend.textContent='Оформление';themes.append(legend);
 const choices=document.createElement('div');choices.className='theme-options';
 const selected=()=>{for(const b of choices.querySelectorAll<HTMLButtonElement>('button'))b.setAttribute('aria-pressed',String(b.dataset.themeChoice===themeFor(state.settings).id));};
 for(const theme of THEMES){const b=document.createElement('button');b.type='button';b.dataset.themeChoice=theme.id;b.textContent=theme.name;b.title=theme.name;b.setAttribute('aria-label',theme.name);b.style.setProperty('--swatch',theme.color);
  b.onclick=()=>{const n=cloneData(state);n.settings.theme=theme.id;n.settings.light=theme.light;if(commit(n)){paint();selected();}};choices.append(b);
 }
 themes.append(choices);body.append(themes);selected();
 if(ads.native)void ads.bannerDiagnostics?.().then(text=>{
  if(!text||!body.isConnected)return;
  const diagnostics=document.createElement('details');diagnostics.className='banner-diagnostics';
  const title=document.createElement('summary');title.textContent='Диагностика баннера';
  const report=document.createElement('pre');report.textContent=text;
  diagnostics.append(title,report);body.append(diagnostics);
 });
}
$('settings').onclick=settings;
function resetFieldView(){
 // An interrupted selection or pour no longer matches the previous instruction.
 const interrupted=scene.selected!==null||scene.busy||pending.count>0||searching;
 interrupt();paint();
 if(interrupted&&!atHome&&!blockers.size&&!locked)message(guidance());
}
reduced.addEventListener('change',()=>{fieldTransition?.cancel();guideEntrance?.cancel();resetFieldView();});
document.addEventListener('click',event=>{
 const button=event.target instanceof Element?event.target.closest('button'):null;
 if(!button||button.disabled)return;
 if(rewardBusy&&event.isTrusted&&!document.hidden)void rewarded.reconcile?.();
 if(interstitialBusy&&event.isTrusted&&!document.hidden&&ads.returnFromInterstitial){
  // A real tap reached the game's controls again. Reconcile the original Next before
  // handling another action (e.g. opening settings); never replay the tap on the new level.
  event.stopImmediatePropagation();event.preventDefault();if(button.id==='continue'&&pendingNext){track('next_input',{transition_id:pendingNext.id});track('next_decision',{transition_id:pendingNext.id,reason:'reconcile'});}void ads.returnFromInterstitial();return;
 }
 if(button.closest('.accessible-field'))return;
 const origin=opener=button.getBoundingClientRect();uiClicks.add(event);
 setTimeout(()=>{if(opener===origin)opener=undefined;},0);
},{capture:true});
document.addEventListener('click',event=>{
 if(!uiClicks.has(event))return;
 opener=undefined;haptic('ui');
 if(event.target instanceof Element&&!event.target.closest('#undo'))audio.ui();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dialog.open&&!atHome){e.preventDefault();settings();}});
dialog.addEventListener('cancel',e=>{e.preventDefault();dismissPanel();});
document.addEventListener('visibilitychange',()=>{block('hidden',document.hidden);if(!document.hidden)message(guidance());});
window.addEventListener('pagehide',()=>block('page',true));window.addEventListener('pageshow',()=>block('page',false));
function syncField(){if(!game)return;const width=$('board').clientWidth,visible=$('board').clientHeight,reserve=document.body.classList.contains('finished')?0:innerHeight<=430?76:114,height=fieldHeight(width,Math.max(1,visible-reserve),scene.slots,goalList(scene.goal).length),key=`${width}x${height}`;
 $('board').style.setProperty('--field-height',height+'px');$('board').classList.toggle('scroll-field',height>visible+1);
 if(key!==previousSize){
  previousSize=key;
  scene.setViewport(width,height,density);game.scale.resize(Math.round(width*density),Math.round(height*density));
 }
 // Position text in the free space under the lowest *touch target*. Never
 // resize the canvas on a change of copy, even when the message wraps.
 const last=scene.positions().reduce((edge,t)=>Math.max(edge,(t.hitY??(t.y+t.h/2))+t.hitH/2),0);
 const lift=Math.max(6,Math.round((visible-last-76)*.72));
 $('feedback').style.setProperty('--guide-bottom',lift+'px');
}
let previousWindow=`${innerWidth}x${innerHeight}`;const observer=new ResizeObserver(()=>{const size=`${innerWidth}x${innerHeight}`;if(size!==previousWindow){previousWindow=size;resetFieldView();}else paint();});observer.observe($('board'));
function onNativeActivity(isActive:boolean){if(isActive&&pendingNext&&blockers.has('native'))track('next_foreground',{transition_id:pendingNext.id});block('native',!isActive);if(isActive){message(guidance());ads.prepare();void recoverRewards();}}
if(Capacitor.isNativePlatform()){
 void App.addListener('resume',()=>touch.refresh());
 void App.addListener('appStateChange',({isActive})=>onNativeActivity(isActive));
 void App.addListener('backButton',()=>{if(dialog.open)dismissPanel();else if(!atHome)settings();else void App.exitApp();});
}
function cancelAssist(){assistRequestId++;assistWorker?.terminate();assistWorker=undefined;clearTimeout(assistTimer);}
function finishTube(before=scene.positions().map(r=>({...r}))){interrupt();hintRoute.clear();activateGame('assist');scene.reflow(before);audio.land();haptic('land',true);paint();setTimeout(()=>paint(),500);}
function buyBoost(kind:Boost){
 if(rewardBusy||interstitialBusy||locked)return;
 if(state.wallet!.coins<ECONOMY.packPrice){coinShop('',kind);return;}
 const next=purchaseBoost(state,kind);if(next&&commit(next)){track('boost_purchase',{reason:kind,amount:ECONOMY.packPrice});close();paint();if(!reduced.matches)$(BOOST_UI[kind].badge).animate([
  {transform:'scale(.88)'},{transform:'scale(1.22)',offset:.48},{transform:'scale(1)'}
 ],{duration:250,easing:'ease-out'});}
}
function askShuffle(){
 if(scene.busy||scene.arranging||mixActive||rewardBusy||assistWorker||won(attempt(state).board,goalFor(state))||locked)return;
 if(!boostStock(state.wallet!,'shuffle')){offerPack('shuffle');return;}
 beginShuffle();
}
function beginShuffle(){
 if(assistWorker)return;const revision=state.revision;track('shuffle_request');
 const body=modal('Перемешиваем…','Подбираем решаемую позицию',[{label:'Отмена',action:()=>{cancelAssist();close();}}]);const id=++assistRequestId;
 const fail=()=>{if(id!==assistRequestId)return;cancelAssist();track('shuffle_result',{status:'UNKNOWN'});modal('Перемешивание не применено','Не удалось подобрать новую позицию. Заряд сохранён. Можно отменить ход или добавить колбу.',[{label:'Понятно',primary:true,action:close}]);};
 try{
  assistWorker=new ShuffleWorker();
  assistWorker.onmessage=({data}:{data:{revision:number;event?:Shuffle}})=>{
   if(id!==assistRequestId||!assistWorker||data.revision!==state.revision||revision!==state.revision)return;
   const canvas=$('board').querySelector('canvas'),veil=document.createElement('img');try{if(canvas){const sample=document.createElement('canvas');sample.width=32;sample.height=32;const context=sample.getContext('2d')!;context.drawImage(canvas,0,0,32,32);if(context.getImageData(0,0,32,32).data.some((v,i)=>i%4===3&&v>8))veil.src=canvas.toDataURL();}}catch{}
   if(!data.event){fail();return;}
   try{const n=reshuffled(state,data.event),paid=spendBoost(n,'shuffle');if(!paid){fail();return;}if(!commit(paid)){cancelAssist();return;}}catch{fail();return;}
   cancelAssist();hintRoute.clear();activateGame('assist');track('shuffle_result',{status:'APPLIED'});track('boost_spent',{reason:'shuffle',amount:1});
   const field=$('board');mixActive=true;field.classList.add('mixing48');if(!reduced.matches&&veil.src.length>2000){veil.className='shuffle-veil';field.append(veil);const fade=veil.animate([{opacity:1,filter:'blur(0px)',transform:'scale(1)'},{opacity:0,filter:'blur(6px)',transform:'scale(1.04)'}],{duration:380,easing:'ease-out'});fade.onfinish=fade.oncancel=()=>veil.remove();}
   if(!reduced.matches)attempt(state).board.forEach((t,i)=>{if(t.length&&!goalAt(goalFor(state),i)&&!sealedTube(attempt(state).board,i,goalFor(state)))scene.land(i,1.8);});
   audio.pour(520,3);const start=performance.now(),seen=new Set<number>(),key=activeKey(state);
   const tick=(now:number)=>{if(document.hidden||atHome||blockers.size||key!==activeKey(state)){veil.remove();field.classList.remove('mixing48');mixActive=false;paint();return;}
    for(const [i,t]of [0,150,320,480].entries())if(now-start>=t&&!seen.has(i)){seen.add(i);haptic(i===3?'colorSeal':'land',i===3);if(i===3)audio.land();}
    if(now-start<560)assistFrame=requestAnimationFrame(tick);else{veil.remove();field.classList.remove('mixing48');mixActive=false;paint();}
   };assistFrame=requestAnimationFrame(tick);paint();
  };
  assistWorker.onerror=e=>{e.preventDefault();fail();};assistWorker.onmessageerror=fail;
  assistWorker.postMessage({revision,level:levelFor(state),attempt:attempt(state),rules:goalFor(state),seed:crypto.getRandomValues(new Uint32Array(1))[0]});assistTimer=setTimeout(fail,3500);paint();
 }catch{fail();}
}
$('shuffle').onclick=askShuffle;
$('board').addEventListener('pointerdown',e=>{if(e.target===$('board'))scene.onTap(null);});

block('home',true);message(guidance());
track('save_load',{status:loaded.future?'future':loaded.corrupt?'corrupt':loaded.unavailable?'unavailable':loaded.recovered?'backup':hasStarted()?'existing':'empty'});
if(loaded.recovered){track('save_recovered',{reason:loaded.newerBackup?'newer_backup':'invalid_primary'});message(guidance());}
function startupIssue(){
 if(loaded.future){showFuture();return;}
 if(locked&&loaded.unavailable){showReadFailure();return;}
 if(loaded.corrupt)showCorrupt();
}
function showFuture(){modal('Нужно обновить игру','Это сохранение создано в более новой версии. Обнови игру, чтобы продолжить. Прогресс сохранён.',[]);}
function showReadFailure(){modal('Прогресс недоступен','Не удалось прочитать сохранение. Прогресс не изменён. Проверь доступ к хранилищу и попробуй ещё раз.',[{label:'Повторить чтение',primary:true,action:()=>{
 const retry=store.load();
 if(retry.recovered)track('save_recovered',{reason:'read_retry'},retry.state.current,retry.state);
 if(retry.future){locked=true;showFuture();return;}
 if(retry.unavailable){showReadFailure();return;}
 state=settleEconomy(retry.state);locked=retry.corrupt;recoveryNotice=recoveryText(retry);
 attemptEntries=new AttemptEntries(state);
 if(retry.corrupt){showCorrupt();return;}
 interrupt();close();scene.reveal();void recoverRewards();
 }}]);}
function showCorrupt(){modal('Сохранение повреждено','Основная и резервная копии не читаются. Начать заново можно только после подтверждения.',[{label:'Начать заново',action:()=>{if(commit(state)){locked=false;close();}}}]);}
let rewardsDisposed=false;
const stopReceipts=rewarded.observe?.(receipt=>deliverReceipts([receipt]));
window.addEventListener('pagehide',event=>{
 if(event.persisted===false){rewardsDisposed=true;stopReceipts?.();}
});
startupIssue();
if(!locked)void recoverRewards();

function postRewardCooldown(){const n=cloneData(state);n.wallet!.adAfter=Date.now()+60000;n.revision++;commit(n);}
function hintShop(){offerPack('hint');}
function offerPack(kind:Boost,afterAd=false){
 if(state.wallet!.coins<ECONOMY.packPrice){coinShop('',kind);return;}
 const ui=BOOST_UI[kind],price=ECONOMY.packPrice;
 const origin=opener??$(ui.id).getBoundingClientRect();
 const body=modal(ui.pack,afterAd?`+${ECONOMY.adCoins} монет начислено · баланс ${state.wallet!.coins}`:'',[
  {label:`Купить за ${price} монет`,primary:true,action:()=>{if(dialog.open&&dialog.classList.contains('pack-dialog'))buyBoost(kind);}},
  {label:'Отмена',action:close}
 ]);
 dialog.classList.add('pack-dialog');
 track('boost_offer',{reason:kind,balance:state.wallet!.coins,amount:price});

 const exchange=document.createElement('div');exchange.className='pack-exchange';
 const cost=document.createElement('div');cost.className='pack-token pack-cost';
 const coin=document.createElement('i');coin.className='coin-icon';coin.setAttribute('aria-hidden','true');
 const amount=document.createElement('strong');amount.textContent=String(price);cost.append(coin,amount);cost.setAttribute('aria-label',`${price} монет`);
 const arrow=document.createElement('span');arrow.className='pack-arrow';arrow.textContent='→';arrow.setAttribute('aria-hidden','true');
 const reward=document.createElement('div');reward.className='pack-token pack-reward';
 const symbols=document.createElement('span');symbols.className='pack-symbols';symbols.setAttribute('aria-hidden','true');
 const icon=$(ui.id).querySelector('svg')!;
 for(let i=0;i<ECONOMY.packHints;i++)symbols.append(icon.cloneNode(true));
 const label=document.createElement('strong');label.textContent=ui.pack;reward.append(symbols,label);
 exchange.append(cost,arrow,reward);body.append(exchange);enterPanel(origin,310,true);
}
function coinShop(notice='',kind?:Boost){
 const current=state.wallet!.coins;
 // Once an attempt ends, show only the confirmed balance. A pending receipt
 // gets a save-only retry, even when the wallet was closed and reopened.
 if(notice||pendingReceipt){
  const retry=pendingReceipt;
  const body=modal('Монеты',retry?'Награда ожидает сохранения. Повторный просмотр не нужен.':notice,[
   {label:retry?'Сохранить награду':'Готово',primary:true,action:()=>{
    if(retry&&pendingReceipt===retry)void watchForCoins(kind);else close();
   }}
  ]);
  const balance=document.createElement('div');balance.className='coin-result shop-balance';
  const amount=document.createElement('strong');amount.textContent=String(current);
  const coin=document.createElement('i');coin.className='coin-icon';coin.setAttribute('aria-hidden','true');
  balance.append('Баланс',coin,amount);body.append(balance);return;
 }
 const body=modal('Монеты','',[{label:`Получить ${ECONOMY.adCoins} монет · реклама`,primary:true,action:()=>{void watchForCoins(kind);}}]);
 track('coins_offer',{reason:kind??'wallet',balance:current,amount:ECONOMY.adCoins});
 const summary=document.createElement('div');summary.className='coin-offer';
 const row=(name:string,value:number,className:string)=>{const el=document.createElement('div');el.className=className;const label=document.createElement('small');label.textContent=name;const number=document.createElement('strong');number.textContent=String(value);el.append(label,number);return el;};
 const gain=row('За просмотр рекламы',ECONOMY.adCoins,'coin-offer-gain');gain.querySelector('strong')!.textContent=`+${ECONOMY.adCoins}`;
 const totals=document.createElement('div');totals.className='coin-offer-totals';
 const balance=row('Сейчас',current,'shop-balance');
 const arrow=document.createElement('span');arrow.textContent='→';arrow.setAttribute('aria-hidden','true');
 totals.append(balance,arrow,row('После рекламы',current+ECONOMY.adCoins,'coin-offer-after'));
 summary.append(gain,totals);
 if(kind){const context=document.createElement('small');context.className='coin-offer-context';context.textContent=`${BOOST_UI[kind].pack} · ${ECONOMY.packPrice} монет`;summary.append(context);}
 body.prepend(summary);
}
$('wallet').onclick=()=>coinShop();$('home-wallet').onclick=()=>coinShop();
async function watchForCoins(kind?:Boost){
 if(rewardBusy||interstitialBusy||locked)return;
 rewardBusy=true;block('reward',true);
 const footer=content.querySelector('.dialog-actions'),cta=footer?.querySelector<HTMLButtonElement>('button');
 if(cta){cta.disabled=true;cta.textContent=pendingReceipt?'Сохраняем награду…':'Загружаем рекламу…';cta.setAttribute('aria-busy','true');}
 if(footer&&!pendingReceipt){const cancel=document.createElement('button');cancel.className='gel-button';cancel.textContent='Отменить';cancel.onclick=()=>{void rewarded.cancel().catch(()=>{});};footer.append(cancel);}
 let credited=false;
 let notice='Реклама пока недоступна. Попробуй позже.',cooldown=false;
 try{
  if(pendingReceipt){if(applyReceipt(pendingReceipt)!=='saved'){notice='Награда ожидает сохранения. Повторный просмотр не нужен.';return;}pendingReceipt=undefined;credited=true;notice='Предыдущая награда сохранена. Повторный просмотр не нужен.';return;}
  if(!state.wallet!.adOrder){const n=cloneData(state);n.wallet!.adOrder=`coins:${newId()}`;n.revision++;if(!commit(n)){notice='Не удалось сохранить предложение. Реклама не запущена.';return;}}
  const order=state.wallet!.adOrder!;track('reward_request',{reason:'coins'});const r=await rewarded.request(order);cooldown=r.wasShown===true||r.status==='rewarded';track('reward_result',{reason:'coins',status:r.status});
  if(r.status==='rewarded'&&r.receipt?.level===order){pendingReceipt=r.receipt;if(applyReceipt(pendingReceipt)==='saved'){pendingReceipt=undefined;credited=true;notice=`+${ECONOMY.adCoins} монет начислено.`;}else notice='Награда получена и ожидает сохранения. Повторный просмотр не нужен.';}
  // A durable event can beat the original request's terminal response.
  else if(!state.wallet!.adOrder){credited=true;notice=`+${ECONOMY.adCoins} монет начислено.`;}
  else if(r.status==='journal_pending')notice='Награда ожидает сохранения. Повторный просмотр не нужен.';
  else if(r.status==='closed')notice='Просмотр не завершён. Монеты не начислены.';
 }catch{/* Persisted offers and native receipts remain available for retry/recovery. */}
 finally{rewardBusy=false;if(cooldown&&!locked)postRewardCooldown();block('reward',false);if(locked){/* The storage recovery dialog owns the screen. */}else if(credited&&kind&&state.wallet!.coins>=ECONOMY.packPrice)offerPack(kind,true);else coinShop(notice,kind);}
}

// Reveal only after synchronous startup has bound controls and restored the theme.
if(!locked&&!loaded.recovered)showOrderNotice(state,$('home-order-note'));
void observeStartup(revealStartup(homeHeroReady),firstFrame);
