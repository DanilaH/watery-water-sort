"""Offline, deterministic editorial selection. Run from the project root; --chapters 1 produces the pilot in /tmp."""
import argparse,collections,itertools,json,random,subprocess,tempfile
from pathlib import Path
arg=argparse.ArgumentParser();arg.add_argument('--chapters',type=int,choices=range(1,9),default=8);count=arg.parse_args().chapters
tmp=tempfile.TemporaryDirectory();binary=Path(tmp.name)/'optimal'
subprocess.run(['g++','-O3','-std=c++17','tools/optimal-levels.cpp','-o',binary],check=True)
def solve(b,ng,mini,ice):
 colors=len(set(sum(b,[])));nums=[]
 for tube in b:
  v=1
  for c in tube:v=v*8+c
  nums.append(v)
 data=[0,0,len(b),colors,ng,int(mini),int(ice),*range(ng),*nums]
 r=subprocess.run([binary],input=' '.join(map(str,data))+'\n',capture_output=True,text=True)
 if r.returncode==3:return None
 r.check_returncode();return json.loads(r.stdout)
def runlen(t):return next((i for i,c in enumerate(reversed(t))if c!=t[-1]),len(t))
def move(b,a,z):
 d=[t[:] for t in b];d[z].append(d[a].pop());return d
kinds=['tight','fork','hold','sprint','mini-park','mini-reuse','ice-early','ice-late','receiver','dual-race','dual-weave','reveal']
# Two extra classic forks and breathing spaces in each chapter. Independently shuffle the eight chapter decks.
def schedule(ch):
 rng=random.Random(8821+ch);deck=kinds*4+['tight','sprint'];rng.shuffle(deck);out=[]
 for pos in range(50):
  if pos==0 and ch==0:kind='fork'
  elif pos==49:kind=['dual-weave','ice-late','fork','mini-reuse'][ch%4]
  else:
   legal=[x for x in deck if (not out or x!=out[-1]) and (not (pos==48 and len(set(deck))>1) or x!=['dual-weave','ice-late','fork','mini-reuse'][ch%4])]
   final=['dual-weave','ice-late','fork','mini-reuse'][ch%4];legal=[x for x in legal if x!=final or deck.count(x)>1]
   kind=(legal or [x for x in deck if x!=final or deck.count(x)>1])[0]
  out.append(kind);deck.remove(kind)
 return out
def candidate(seed,k):
 rng=random.Random(seed);n=rng.choice([4,5] if k=='sprint' else [5,5,6,6,7]);ng=2 if k.startswith('dual') else int(k=='receiver');mini=k.startswith('mini');ice=k.startswith('ice')
 seq=list(range(n))*4;rng.shuffle(seq);b=[[i]*4 for i in range(ng)]+([[]] if mini or ice else [])+[seq[j:j+4] for j in range(0,4*n,4)]
 if any(len(set(t))==1 for t in b[ng+mini+ice:]):return
 b.append([])
 if k=='sprint':b.append([])
 if k=='hold': # one partially filled pair plus one completely free tube
  a=rng.randrange(n);b=move(b,a,len(b)-1);b.append([])
 if len(b)>10:return
 r=solve(b,ng,mini,ice)
 if not r:return
 p=r['path'];length=len(p);facts={'opt':length}
 if length<7 or length>29 or length-r['lowerBound']>5:return
 if k=='sprint' and length>13:return
 if k=='tight' and length<15:return
 if k=='hold':
  if not b[p[0]['to']] or any(m['to']==len(b)-1 for m in p[:2]):return
 if k=='fork':
  # Can a plausible, non-equivalent opening to the sole empty tube make this board unsolvable?
  z=len(b)-1;trap=None
  for a,t in enumerate(b[:-1]):
   if a==p[0]['from']:continue
   d=[v[:] for v in b];q=runlen(t);d[z]=t[-q:];del d[a][-q:]
   if solve(d,0,False,False) is None:trap=a;break
  if trap is None:return
  facts['deadOpening']=[trap,z]
 if mini:
  if not(any(m['to']==0 for m in p) and any(m['from']==0 for m in p)):return
  # Removing the empty mini must close the solution or strictly increase the optimum.
  alt=solve(b[1:],0,False,False)
  if alt and alt['optimal']<=length:return
  facts['withoutMini']=alt['optimal'] if alt else 'unsolvable'
 if ice or k=='mini-reuse' or ng:
  d=[t[:] for t in b];thaw=None;targets=[]
  for j,m in enumerate(p,1):
   a,z,q=m['from'],m['to'],m['amount']
   d[z]+=d[a][-q:];del d[a][-q:]
   if ice and thaw is None and len(d[z])==4 and len(set(d[z]))==1:thaw=j
   if z<ng:targets.append((j,z,len(d[z])))
  if k=='mini-reuse' and len({m['color'] for m in p if m['to']==0})<2:return
  if ice:
   if not any(m['to']==0 for m in p) or thaw is None:return
   if (k=='ice-early' and thaw>5) or (k=='ice-late' and thaw<7):return
   facts['thaw']=thaw
  if k=='receiver' and (len(targets)<2 or targets[0][0]<2):return
  if ng==2:
   first=min(j for j,z,f in targets if f==8);used=len({z for j,z,f in targets if j<=first})
   if used!=(1 if k=='dual-race' else 2):return
   facts['firstReceiverSealed']=first
 l={'colors':n,'initial':b,'seed':seed}
 if ng:
  gs=[{'index':i,'color':i,'capacity':8}for i in range(ng)]
  if ng==1:l['goal']=gs[0]
  else:l['goals']=gs
 if ice:l['ice']=0
 if mini:l['mini']=0
 if k=='reveal':
  # Exactly two concealed units. Can the same visible first move win under BOTH possible assignments?
  slots=[(i,rng.choice([0,1]))for i,t in enumerate(b) if t and i!=p[0]['from']];rng.shuffle(slots)
  pairs=[(a,z)for a,z in itertools.combinations(slots,2)if b[a[0]][a[1]]!=b[z[0]][z[1]]]
  if not pairs:return
  (a,h),(z,v)=pairs[0];d=[t[:] for t in b];d[a][h],d[z][v]=d[z][v],d[a][h];m=p[0];f,t,q=m['from'],m['to'],m['amount'];d[t]+=d[f][-q:];del d[f][-q:]
  if solve(d,0,False,False) is None:return
  l['hidden']=[{'index':a,'layers':[h]},{'index':z,'layers':[v]}]
 return l,r,facts
def pack(path):return ''.join('%x%x%x%x'%(m['from'],m['to'],m['amount'],m['color'])for m in path)
# An invariant bucket is cheap; exact colour/permutation equivalence is checked inside collisions.
def canon(l,p):
 b=l['initial'];gs=l.get('goals',[l['goal']]if 'goal'in l else[]);special={g['index'] for g in gs}|{l[k] for k in ('ice','mini')if k in l};ts=[tuple(p[c] for c in t)for t in b]
 return tuple(sorted((p[g['color']],ts[g['index']])for g in gs)),tuple((k,ts[l[k]])for k in ('mini','ice')if k in l),tuple(sorted(t for i,t in enumerate(ts)if i not in special))
seen=collections.defaultdict(list)
def bucket(l):
 return (l['colors'],len(l['initial']),len(l.get('goals',[]))+int('goal'in l),'mini'in l,'ice'in l,tuple(sorted(tuple(next(j for j,x in enumerate(t)if x==c) for c in t)for t in l['initial'])))
def add(l):
 group=seen[bucket(l)];key=canon(l,range(l['colors']))
 if group and any(canon(l,p) in group for p in itertools.permutations(range(l['colors']))):return False
 group.append(key);return True
for l in json.loads(Path('src/core/levels.json').read_text()):add(l)
rows=[];audit=[];draws=0
for ch in range(count):
 for pos,k in enumerate(schedule(ch)):
  stage=101+50*ch+pos;candidates=[]
  for i in range(3000):
   seed=stage*10000+i;draws+=1;c=candidate(seed,k)
   if c:candidates.append(c)
   if len(candidates)>=5 and i>=7:break
  if not candidates:raise RuntimeError((stage,k))
  target=(11 if k=='sprint' else 15+((stage*3+ch)%7))
  for l,r,facts in sorted(candidates,key=lambda c:abs(c[1]['optimal']-target)):
   if add(l):break
  else:raise RuntimeError('duplicate pool')
  plus=solve(l['initial']+[[]],len(l.get('goals',[]))+int('goal'in l),'mini'in l,'ice'in l);assert plus
  rows.append(dict(id='water-%03d'%stage,version=1,**l,path=pack(r['path']),extraPath=pack(plus['path'])))
  audit.append(dict(stage=stage,kind=k,draws=i+1,accepted=len(candidates),seed=l['seed'],**facts))
 print('chapter',ch+1,'size',len(rows),'draws',draws,flush=True)
from campaign_pacing import pace
rows,audit=pace(rows,audit)
out=Path('src/core/levels-extension.json'if count==8 else '/tmp/water-pilot.json');out.write_text('[\n'+',\n'.join(json.dumps(r,separators=(',',':'))for r in rows)+'\n]\n')
Path('docs/audits/campaign-500/selection.json' if count==8 else '/tmp/water-pilot-selection.json').write_text(json.dumps(audit,separators=(',',':'))+'\n')
