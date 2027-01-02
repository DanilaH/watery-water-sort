"""Independently replay and rule out shorter solutions with and without the first extra bottle."""
import collections,json,subprocess,sys,tempfile
from pathlib import Path
path=Path(sys.argv[1] if len(sys.argv)>1 else 'src/core/levels-extension.json')
bank=json.loads(path.read_text());assert len(bank)==(400 if len(sys.argv)==1 else 50)
if len(sys.argv)==1:
 audit=json.loads(Path('docs/audits/campaign-500/selection.json').read_text())
 assert len(audit)==len(bank)
 for chapter in range(8):
  batch=audit[chapter*50:(chapter+1)*50];counts=collections.Counter(x['kind'] for x in batch)
  assert len(counts)==12 and min(counts.values())>=4
 assert all(a['kind']!=b['kind'] for a,b in zip(audit,audit[1:]))
 assert all((a['kind']=='sprint')==(i%10==5) for i,a in enumerate(audit))
 for i,(row,a) in enumerate(zip(bank,audit)):
  assert (a['stage'],a['seed'],a['opt'])==(101+i,row['seed'],len(row['path'])//4)
  assert len(row['initial'])<=10 and all(row['initial'][g['index']] for g in row.get('goals',[row['goal']] if 'goal' in row else []))
if len(sys.argv)==1:
 revisions=json.loads(Path('src/core/levels-mastery.json').read_text())
 audit=json.loads(Path('docs/audits/campaign-500/mastery.json').read_text())
 stages=[a['stage'] for a in audit]
 assert len(stages)==len(revisions)==75 and stages==sorted(set(stages))
 assert [sum(1 for n in stages if lo<n<=lo+50) for lo in range(250,500,50)]==[5,10,15,20,25]
 for l,a in zip(revisions,audit):
  n=a['stage']
  assert l['id']==bank[n-101]['id'] and l['version']==2 and n%10!=6
  assert len(l['initial'])<=10
 # New short interludes replace selected sprint slots without mutating v1.
 short=json.loads(Path('src/core/levels-short.json').read_text())
 sprints={l['id'] for l in bank[5::10]}
 assert len(short)==len({l['id'] for l in short})==16
 for l in short:
  assert l['id'] in sprints and l['version']==2 and not l.get('hard')
  assert 9<=len(l['path'])//4<=12 and len(l['initial'])<=10
  assert all(l['initial'][g['index']] for g in l.get('goals',[l['goal']] if 'goal' in l else []))
 bank=bank+revisions+short
proof=[];ratings={}
for i,l in enumerate(bank):
 if i<400:assert l['id']=='water-%03d'%(i+101) and l['version']==1
 for extra,k in enumerate(['path','extraPath']):
  h=l[k];assert h and len(h)%4==0
  moves=[dict(zip(['from','to','amount','color'],map(lambda c:int(c,16),h[j:j+4])))for j in range(0,len(h),4)]
  proof.append(dict(level=i,extra=extra,optimal=len(moves),path=moves))
  if not extra:ratings[l['id']+'@'+str(l['version'])]={'three':len(moves),'two':len(moves)+max(2,(len(moves)+4)//5)}
with tempfile.TemporaryDirectory() as d:
 def dump(name,v):
  p=Path(d)/name;p.write_text(json.dumps(v));return str(p)
 subprocess.run([sys.executable,'tools/verify-optimal.py',dump('paths.json',proof),'--levels',dump('bank.json',bank),'--ratings-file',dump('ratings.json',ratings)],check=True)
