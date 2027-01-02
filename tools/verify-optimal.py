"""Independent bounded search: own transitions, tuple states, no production solver."""
import json,time,math,sys
from pathlib import Path
args=sys.argv[1:];proof_output=None
ratings_file=Path('src/core/ratings.json')
if '--ratings-file' in args:
 i=args.index('--ratings-file');ratings_file=Path(args[i+1]);del args[i:i+2]
subset='--ratings-subset' in args
if subset:args.remove('--ratings-subset')
if '--proof-output' in args:
 proof_output=Path(args[args.index('--proof-output')+1]);del args[args.index('--proof-output'):args.index('--proof-output')+2]
seeded='--levels' in args
assert not(seeded and '--write' in args), 'Do not overwrite historical rating bank with prepared starts'
level_source=Path(args[args.index('--levels')+1]) if seeded else Path('src/core/levels.json')
if seeded:del args[args.index('--levels'):args.index('--levels')+2]
levels=json.loads(level_source.read_text());source=Path(next((s for s in args if s!='--write'),'docs/audits/campaign-39/optimal.json'));rows=[json.loads(s)for s in source.read_text().splitlines()]if source.suffix=='.jsonl'else json.loads(source.read_text());proofs=[]
assert len(rows)==len(levels)*2 and {(r['level'],int(r['extra'])) for r in rows}=={(i,extra) for i in range(len(levels)) for extra in [0,1]}, 'Incomplete optimal proof bank'
for row in rows:
 initial=levels[row['level']]['initial']+([[]]if row['extra']else[]);colors=levels[row['level']]['colors'];level=levels[row['level']];goals=level.get('goals',[level['goal']] if level.get('goal') else []);first=len(goals);mini=level.get('mini');ice=level.get('ice');fixed=first+int(mini is not None)+int(ice is not None);goal_colors={g['color'] for g in goals};seen={};nodes=0
 assert [g['index'] for g in goals]==list(range(first)), 'Offline proof expects fixed prefix goals'
 assert mini is None or mini==first
 def capacity(i):return 8 if i<first else 2 if i==mini else 4
 def sealed(t,i):return i!=mini and len(t)==capacity(i) and len(set(t))==1 and (i<first or t[0] not in goal_colors)
 def finished(b,opened):return opened and all((len(b[g['index']])==8 and set(b[g['index']])=={g['color']})for g in goals) and (mini is None or not b[mini]) and all(not t or len(t)==4 and len(set(t))==1 and t[0] not in goal_colors for i,t in enumerate(b) if i>=first and i!=mini)
 def runs(b):return sum(sum(i==0 or t[i-1]!=c for i,c in enumerate(t))for t in b)-colors
 def search(b,left,opened):
  global nodes
  nodes+=1
  if runs(b)>left:return False
  if finished(b,opened):return True
  if left==0:return False
  key=(b[:fixed],tuple(sorted(b[fixed:])),opened)
  if seen.get(key,-1)>=left:return False
  seen[key]=left
  for a,t in enumerate(b):
   if not t or a<first or a==ice and not opened:continue
   c=t[-1];group=1
   while group<len(t) and t[-group-1]==c:group+=1
   for z,d in enumerate(b):
    limit=capacity(z)
    if a==z or z==ice and not opened or len(d)==limit or d and d[-1]!=c or z<first and c!=goals[z]['color']:continue
    q=min(group,limit-len(d));n=list(b);n[a]=t[:-q];n[z]=d+(c,)*q
    unlocked=opened or not sealed(t,a) and sealed(n[z],z)
    if search(tuple(n),left-1,unlocked):return True
  return False
 started=time.time();found_shorter=search(tuple(map(tuple,initial)),row['optimal']-1,ice is None);assert not found_shorter,row
 b=[list(t)for t in initial];opened=ice is None;thaw_move=None
 for step,m in enumerate(row['path'],1):
  assert opened or m['from']!=ice and m['to']!=ice
  a,z=b[m['from']],b[m['to']];source_sealed=sealed(a,m['from']);c=a[-1];g=1
  while g<len(a)and a[-1-g]==c:g+=1
  limit=capacity(m['to'])
  assert m['from']>=first and (m['to']>=first or c==goals[m['to']]['color'])
  assert (not z or z[-1]==c)and m['amount']==min(g,limit-len(z))and c==m['color'];z.extend(a[-m['amount']:]);del a[-m['amount']:]
  if not opened and not source_sealed and sealed(z,m['to']):opened=True;thaw_move=step
 assert finished(b,opened)
 if 'thawMove' in row:assert row['thawMove']==thaw_move
 proofs.append({**row,**({'thawMove':thaw_move}if ice is not None else{}),'independentNoShorterPath':True,'proofNodes':nodes,'proofMs':round((time.time()-started)*1000,2)})
 print(row['level']+1,row['extra'],row['optimal'],nodes,flush=True)
if '--write'in sys.argv:
 Path('docs/audits/campaign-39').mkdir(parents=True,exist_ok=True);Path('docs/audits/campaign-39/optimal.json').write_text(json.dumps(proofs,indent=2)+'\n')
if proof_output:proof_output.write_text(json.dumps(proofs,indent=2)+'\n')
ratings={levels[r['level']]['id']+'@'+str(levels[r['level']]['version']):{'three':r['optimal']+r.get('setup',0),'two':r['optimal']+r.get('setup',0)+max(2,math.ceil((r['optimal']+r.get('setup',0))*.2))}for r in rows if not r['extra']}
if '--write'in sys.argv:Path('src/core/ratings.json').write_text(json.dumps(ratings,indent=2)+'\n')
else:
 actual=json.loads(ratings_file.read_text())
 assert all(actual.get(k)==v for k,v in ratings.items()) if subset else actual==ratings
print(f'Verified {len(rows)} optimal paths and all star thresholds')
