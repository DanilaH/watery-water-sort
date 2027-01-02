import original from '../../src/core/levels.json' with {type:'json'};
import archived from '../../src/core/levels-v64.json' with {type:'json'};
import authored from '../../docs/audits/campaign-54/optimal.json' with {type:'json'};
import prepared from '../../docs/audits/campaign-54/prepared.json' with {type:'json'};
import revised from '../../docs/audits/campaign-65/optimal.json' with {type:'json'};
import ready from '../../docs/audits/campaign-65/prepared.json' with {type:'json'};

// The historical bank covers 100 stable content indices. Each new proof file
// contains only the rows whose previous revisions are in the sparse archive.
function replace<T extends {level:number;extra:number}>(bank:T[],patch:T[]){
 const indices=archived.map(old=>original.findIndex(l=>l.id===old.id));
 return bank.map(p=>{
  const slot=indices.indexOf(p.level);
  if(slot<0)return p;
  const r=patch.find(row=>row.level===slot&&row.extra===p.extra);
  if(!r)throw Error('Missing current proof for '+original[p.level].id);
  return {...r,level:p.level};
 });
}
export const currentProof=replace(authored,revised);
export const preparedProof=replace(prepared,ready);
