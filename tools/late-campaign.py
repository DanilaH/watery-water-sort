"""Build the post-250 mastery boards and an audit of the actual pre-thaw choices."""
import collections,itertools,json,random,subprocess,tempfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
BANK=ROOT/'src/core/levels-mastery.json'
AUDIT=ROOT/'docs/audits/campaign-500/mastery.json'
# Positions within each ten: leave its short break alone; chapter finales combine prior skills.
OFFSETS=[[3,18,29,39,50],[2,8,14,20,24,31,38,42,48,50],
 [2,5,9,13,18,20,23,29,32,35,39,42,45,48,50],
 [2,4,8,10,13,15,18,20,22,24,28,30,33,35,38,40,42,45,48,50],
 [1,3,5,8,10,12,14,17,19,21,23,25,28,30,32,34,37,39,41,43,44,45,47,48,50]]
PATTERNS=[['park','valve','receiver'],['receiver','veil','fork','valve'],
 ['fork','valve','veil','relay','weave'],['relay','weave','fork','veil','deep','valve'],
 ['weave','deep','veil','relay-fork','valve','relay','fork','weave']]
def schedule():
 for ch,offsets in enumerate(OFFSETS):
  for i,off in enumerate(offsets):
   kind=PATTERNS[ch][i%len(PATTERNS[ch])] if off!=50 else ['park','fork','relay','deep','relay-fork'][ch]
   yield 250+50*ch+off,kind
def read(p):return json.loads(p.read_text())
def dump(p,rows):p.write_text('[\n'+',\n'.join(json.dumps(r,separators=(',',':'))for r in rows)+'\n]\n')
def packed(path):return ''.join('%x%x%x%x'%(m['from'],m['to'],m['amount'],m['color']) for m in path)
def solve(binary,b,g,mini,ice=True):
 ns=[]
 for t in b:
  n=1
  for c in t:n=n*8+c
  ns.append(n)
 assert len(b)<=11
 request=[0,0,len(b),len(set(itertools.chain.from_iterable(b))),g,int(mini),int(ice),*range(g),*ns]
 p=subprocess.run([binary],input=' '.join(map(str,request))+'\n',capture_output=True,text=True)
 if p.returncode==3:return None
 p.check_returncode();return json.loads(p.stdout)
def shifted(b,a,z,q):
 v=list(b);v[a]=b[a][:-q];v[z]=b[z]+b[a][-q:];return tuple(v)
def options(b,g,mini):
 ice=g+mini
 for a in range(g,len(b)):
  t=b[a]
  if not t or a==ice:continue
  c=t[-1];q=next((i for i,x in enumerate(reversed(t)) if x!=c),len(t))
  for z,u in enumerate(b):
   cap=8 if z<g else 2 if mini and z==g else 4
   if z==ice or a==z or len(u)>=cap or u and u[-1]!=c or z<g and z!=c:continue
   n=min(q,cap-len(u));d=shifted(b,a,z,n)
   sealed=lambda i,v: not(mini and i==g) and len(v)==(8 if i<g else 4) and len(set(v))==1 and (i<g or v[0]>=g)
   yield a,z,d,not sealed(a,t) and sealed(z,d[z])
def thaw_distance(b,g,mini):
 """Breadth first up to the first seal. None = entire locked region exhausted; -1 = budget."""
 fixed=g+mini+1
 def key(x):return x[:fixed]+tuple(sorted(x[fixed:]))
 q=collections.deque([(b,0)]);seen={key(b)}
 while q:
  cur,steps=q.popleft()
  for _,__,d,opened in options(cur,g,mini):
   if opened:return steps+1
   k=key(d)
   if k in seen:continue
   if len(seen)>=10000:return -1
   seen.add(k);q.append((d,steps+1))
 return None
def open_board(binary,stage,kind,seed):
 rng=random.Random(seed);g={'valve':1,'weave':2,'veil':0}[kind];mi=g
 n=rng.choice([4,5] if stage<=300 else [5,6]);deck=list(range(n))*4;rng.shuffle(deck)
 full=[tuple(deck[i:i+4])for i in range(0,len(deck),4)]
 if any(len(set(t))==1 for t in full):return
 b=tuple([(i,)*4 for i in range(g)]+[()]+full+([()] if kind=='veil' else []))
 r=solve(binary,b,g,True,False)
 if not r:return
 p=r['path'];first=p[0];facts={'stage':stage,'kind':kind};hidden=None
 if kind=='veil':
  a,z,q,c=(first[k] for k in ('from','to','amount','color'));h=len(b[a])-q-1
  if z!=mi or h<0 or b[a][h]==c:return
  # The buffer exposes one of two concealed layers. Swapping just those two colours
  # must preserve the legal first move (including its amount) AND a winning continuation.
  for j,t in enumerate(b):
   if not t or j in (mi,a):continue
   d=0
   if t[d] in (c,b[a][h]):continue
   alt=list(map(list,b));alt[a][h],alt[j][d]=alt[j][d],alt[a][h]
   if solve(binary,shifted(tuple(map(tuple,alt)),a,z,q),g,True,False):
    hidden=[{'index':a,'layers':[h]},{'index':j,'layers':[d]}];break
  if not hidden:return
  facts['revealMove']=1
 else:
  # A parked layer exposes the colour immediately fed from the same source to a goal.
  link=next((j+1 for j,(m,v) in enumerate(zip(p,p[1:])) if m['to']==mi and m['from']==v['from'] and v['to']<g and m['color']!=v['color']),None)
  if not link:return
  if g==2:
   counts=[4,4]
   for m in p:
    if m['to']<g:counts[m['to']]+=m['amount']
    if max(counts)==8:break
   if min(counts)<=4:return
  facts['parkMove']=link
 # Removing the mini cannot leave an equally short answer.
 alt=solve(binary,b[:mi]+b[mi+1:],g,False,False)
 if alt and alt['optimal']<=len(p):return
 facts['withoutMini']=alt['optimal'] if alt else 'unsolvable'
 extra=solve(binary,b+((),),g,True,False)
 row=dict(id=f'water-{stage:03d}',version=2,seed=seed,colors=n,initial=b,mini=mi,path=packed(p),extraPath=packed(extra['path']))
 gs=[dict(index=i,color=i,capacity=8)for i in range(g)]
 if g==2:row['goals']=gs
 if g==1:row['goal']=gs[0]
 if hidden:row['hidden']=hidden
 if g==2 or stage%50==0:row['hard']=True
 return row,facts
def candidate(binary,stage,kind,seed):
 if kind in ('valve','weave','veil'):return open_board(binary,stage,kind,seed)
 rng=random.Random(seed);g=int(kind in ('receiver','relay','relay-fork'));mini=kind!='receiver';ice=g+mini
 n=rng.choice([4,5] if stage<=300 else [5,5,6])
 deck=list(range(n))*4;rng.shuffle(deck)
 normal=[tuple(deck[i:i+4])for i in range(0,len(deck),4)]
 if any(len(set(t))==1 for t in normal):return
 b=tuple([(0,)*4]*g+[()]*(mini+1)+normal+([] if mini else [()]))
 # The mini is the only open buffer on these boards. A receiver accepts only its own colour.
 r=solve(binary,b,g,mini)
 if not r:return
 path=r['path'];ice_step=next((j for j,m in enumerate(path)if m['to']==ice),None)
 if ice_step is None:return
 cur=b;mini_moves=[];thaw=0
 for step,m in enumerate(path,1):
  a,z,v,opened=next(x for x in options(cur,g,mini) if x[:2]==(m['from'],m['to']))
  if mini and z==g:mini_moves.append((step,m['color']))
  cur=v
  if opened:thaw=step;break
 if not thaw or mini and not mini_moves or g and z!=0:return
 if kind=='relay-fork' and (path[0]['to']!=g or not any(m['to']==0 for m in path[:thaw-1])):return
 dist=thaw_distance(b,g,mini)
 if not dist or dist < (6 if kind in ('deep','relay-fork') else 3):return
 facts={'minToThaw':dist,'routeThaw':thaw,'firstIceUse':ice_step+1}
 if kind in ('fork','deep','relay-fork'):
  if path[0]['to']!=g:return
  for a,z,d,opened in options(b,g,mini):
   if z==g and not opened and b[a][-1]!=path[0]['color'] and thaw_distance(d,g,mini) is None:
    facts['deadOpening']=[a,z];break
  else:return
 extra=solve(binary,b+((),),g,mini)
 row=dict(id='water-%03d'%stage,version=2,seed=seed,colors=n,initial=b,ice=ice,path=packed(path),extraPath=packed(extra['path']))
 if mini:row['mini']=g
 if g:row['goal']=dict(index=0,color=0,capacity=8)
 if kind in ('deep','fork','relay-fork') or stage%50==0:row['hard']=True
 return row,dict(stage=stage,kind=kind,**facts)
def fingerprint(row):
 # Enumerate colour renamings, preserving receiver colour and special tube roles.
 b=row['initial'];g=len(row.get('goals',[]))+int('goal'in row);mini='mini'in row;fixed=g+mini+int('ice'in row)
 return (g,mini,'ice'in row,min(tuple(sorted((p[i],tuple(p[c] for c in t))for i,t in enumerate(b[:g])))+tuple(tuple(p[c] for c in t) for t in b[g:fixed])+tuple(sorted(tuple(p[c] for c in t)for t in b[fixed:])) for gs in itertools.permutations(range(g)) for perm in itertools.permutations(range(g,row['colors'])) for p in [gs+perm]))
def main():
 rows=[];audit=[];seen=set()
 # Check both previous banks too. First compare invariant tube lengths/roles;
 # only canonicalize old boards in potentially colliding buckets.
 def shape(r):return (r['colors'],int('goal'in r)+len(r.get('goals',[])),'mini'in r,'ice'in r,tuple(sorted(map(len,r['initial']))))
 previous=collections.defaultdict(list)
 for r in read(ROOT/'src/core/levels.json')+read(ROOT/'src/core/levels-extension.json'):previous[shape(r)].append(r)
 with tempfile.TemporaryDirectory() as temp:
  binary=Path(temp)/'solver';subprocess.run(['g++','-O3','-std=c++17',ROOT/'tools/optimal-levels.cpp','-o',binary],check=True)
  for stage,kind in schedule():
   for i in range(12000):
    seed=stage*100000+i;res=candidate(binary,stage,kind,seed)
    if res:
     row,facts=res;k=fingerprint(row)
     seen.update(fingerprint(old) for old in previous.pop(shape(row),[]))
     if k not in seen:break
   else:raise ValueError((stage,kind))
   seen.add(k);rows.append(row);audit.append(dict(**facts,candidates=i+1))
   print(stage,kind,i+1,facts,flush=True)
 dump(BANK,rows);dump(AUDIT,audit)
if __name__=='__main__':main()
