"""Arrange already selected boards; keep each chapter's opening identity and finale where required."""
def pace(rows, audit):
    ordered=[]; facts=[]; last=None
    for start in range(0,len(rows),50):
        pool=list(zip(rows[start:start+50],audit[start:start+50]))
        finale=pool.pop()
        for pos in range(50):
            if pos==49:
                row,info=finale
            else:
                short=pos in (5,15,25,35,45)
                # Stable choice; keep the inaugural fork and avoid a repeated chapter boundary.
                candidates=[i for i,(_,a) in enumerate(pool) if (a['kind']=='sprint')==short and a['kind']!=last and (pos!=48 or a['kind']!=finale[1]['kind'])]
                if not candidates:raise ValueError(('cannot pace chapter',start,pos))
                row,info=pool.pop(candidates[0])
            stage=101+start+pos
            row=dict(row,id=f'water-{stage:03d}')
            if info['kind']=='fork' or info['opt']>=21 or pos==49:row['hard']=True
            ordered.append(row);facts.append(dict(info,stage=stage));last=info['kind']
    return ordered,facts
