import {cloneData} from '../compat';
import {creditCoins,parseTubeTarget} from './economy';
import {grantExtra,levelByKey,type Save} from './session';

export type Receipt={token:string;level:string};
export type Delivery={state:Save;granted:'coins'|string|null};
/** Undefined means retain the native receipt. An unrecognized entitlement is not an acknowledgement. */
export function reconcileReceipt(state:Save,r:Receipt):Delivery|undefined{
 if(!state.wallet||typeof r?.token!=='string'||!r.token.length||r.token.length>100||typeof r.level!=='string')return;
 if(state.wallet.receipts.includes(r.token))return {state,granted:null};
 if(r.level.startsWith('coins:')){
  const next=creditCoins(state,r.token,r.level);return next?{state:next,granted:'coins'}:undefined;
 }
 const target=parseTubeTarget(r.level),level=target&&levelByKey(target.key);
 if(!target||!level||level.colors<=2)return;
 const applied=grantExtra(state,target.key,target.number),next=applied===state?cloneData(state):applied;
 if(applied===state)next.revision++;
 next.wallet!.receipts.push(r.token);
 return {state:next,granted:applied===state?null:target.key};
}
