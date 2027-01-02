/** Reprove only the changed puzzles. Proof indices in campaign-65 refer to levels-v64.json.
 * Previous proofs remain immutable so a resumed attempt keeps its own targets. */
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import original from '../src/core/levels.json' with {type:'json'};
import previous from '../src/core/levels-v64.json' with {type:'json'};
import {goalStart} from '../src/core/goalStart';
import {goalList, transition, type Move} from '../src/core/rules';
import {levelGoals, type Level} from '../src/core/session';

const levels=previous.map(old=>{
 const l=original.find(l=>l.id===old.id);
 if(!l || l.version!==old.version+1)throw Error('Missing revision after '+old.id);
 return l as Level;
});
const prepared=levels.map(l=>{
 let initial=l.initial;
 const prefix=goalStart(l);
 for(const m of prefix)initial=transition(initial,m,levelGoals(l)).board;
 return {...l,initial,setup:prefix.length};
});
type Proof={level:number;extra:number;optimal:number;path:Move[];setup?:number};
const temp=mkdtempSync(join(tmpdir(),'campaign65-')),dir='docs/audits/campaign-65';
const binary=join(temp,'optimal');
function prove(bank:Level[]):Proof[]{
 const input=bank.flatMap((l,i)=>[0,1].map(extra=>{
  const gs=goalList(levelGoals(l));
  const tubes=[...l.initial,...(extra?[[]]:[])];
  return [i,extra,tubes.length,l.colors,gs.length,Number(l.mini!==undefined),Number(l.ice!==undefined),
   ...gs.map(g=>g.color),...tubes.map(t=>t.reduce((v,c)=>(v<<3)|c,1))].join(' ');
 })).join('\n')+'\n';
 return execFileSync(binary,[],{input,encoding:'utf8'}).trim().split('\n').map(s=>JSON.parse(s));
}
function verify(name:string,bank:Level[],results:Proof[]){
 const bankFile=join(temp,'levels.json'),proof=join(temp,'proof.jsonl'),output=join(temp,name);
 writeFileSync(bankFile,JSON.stringify(bank));
 writeFileSync(proof,results.map(r=>JSON.stringify(r)).join('\n')+'\n');
 execFileSync('python3',['tools/verify-optimal.py',proof,'--levels',bankFile,
  '--ratings-file',join(temp,'ratings.json'),'--ratings-subset','--proof-output',output],{stdio:'inherit'});
 // Wall-clock timings are incidental and change between otherwise identical runs.
 return JSON.stringify(JSON.parse(readFileSync(output,'utf8')),(key,v)=>key==='ms'||key==='proofMs'?undefined:v,2)+'\n';
}
try{
 execFileSync('g++',['-O3','-std=c++17','tools/optimal-levels.cpp','-o',binary]);
 const authored=prove(levels),ready=prove(prepared);
 const ratings=JSON.parse(readFileSync('src/core/ratings.json','utf8'));
 const routes=JSON.parse(readFileSync('src/core/optimalRoutes.json','utf8'));
 const starts=JSON.parse(readFileSync('src/core/goalStartRoutes.json','utf8'));
 for(const r of authored){
  const l=levels[r.level],key=`${l.id}@${l.version}`;
  if(!r.extra){
   // Keep the intended early seals when there are several equally short solutions.
   if(l.witness.length!==r.optimal)throw Error('Suboptimal authored route '+key);
   r.path=l.witness;
   ratings[key]={three:r.optimal,two:r.optimal+Math.max(2,Math.ceil(r.optimal*.2))};
  }
  // Buying a spare tube must not contradict a tutorial when the same
  // solution is still optimal. Verify this route in the larger field too.
  if(r.extra&&r.optimal===l.witness.length)r.path=l.witness;
  routes[key+(r.extra?'+':'')]=r.path;
 }
 for(const r of ready){
  const l=prepared[r.level],base=authored.find(v=>v.level===r.level&&v.extra===r.extra)!;
  r.setup=l.setup;
  if(r.optimal+l.setup!==base.optimal)throw Error('Prepared scale changed '+l.id);
  if(l.setup)starts[`${l.id}@${l.version}${r.extra?'+':''}`]=r.path;
  else r.path=base.path;
 }
 const scale=JSON.stringify(ratings,null,2)+'\n';
 writeFileSync(join(temp,'ratings.json'),scale);
 const a=verify('optimal',levels,authored),p=verify('prepared',prepared,ready);
 mkdirSync(dir,{recursive:true});
 writeFileSync(join(dir,'optimal.json'),a);
 writeFileSync(join(dir,'prepared.json'),p);
 writeFileSync('src/core/ratings.json',scale);
 writeFileSync('src/core/optimalRoutes.json',JSON.stringify(routes)+'\n');
 writeFileSync('src/core/goalStartRoutes.json',JSON.stringify(starts)+'\n');
 console.log('Independently proved',authored.length+ready.length,'revised paths. Previous ratings and routes retained.');
}finally{rmSync(temp,{recursive:true,force:true});}
