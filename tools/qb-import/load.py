import json,sys,re,time,os,random,collections,datetime
sys.path.insert(0,'/home/user/qb-import')
import db
from plan import inv,C,norm,contact_for
APPLY='--apply' in sys.argv
BATCH='qb-2026-12-05'
PROP='01KDVDNA00K7VF2PAYH5SD1M8W'
NOW=datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
A='0123456789ABCDEFGHJKMNPQRSTVWXYZ'
def ulid():
    t=int(time.time()*1000); s=''
    for _ in range(10): s=A[t%32]+s; t//=32
    return s+''.join(random.choice(A) for _ in range(16))
def okdate(d):
    if not d: return None
    try: x=datetime.date.fromisoformat(d)
    except: return None
    return d if datetime.date(2019,1,1)<=x<=datetime.date(2027,3,1) else None
cust={}
for i in inv: cust.setdefault((i['customer_id'],i['customer']),[]).append(i)
SPEC={'Spinelli, Sal'}
review=[]; newcontacts=[]; links=[]
def rv(owner,kind,summary,details=None,inv_id=None,animal=None):
    review.append(dict(id=ulid(),owner_id=owner,animal_id=animal,kind=kind,summary=summary,details=details or {},qb_invoice_id=inv_id))
owner_of={}
def split(n):
    if ',' in n:
        l,f=n.split(',',1); return f.strip(),l.strip()
    p=n.split(); return ' '.join(p[:-1]),p[-1]
for (cid,name),L in cust.items():
    kinds={e['kind'] for i in L for l in i['lines'] for e in l.get('events',[]) if not i['voided']}
    c=None if name in SPEC else contact_for(name)
    if c: oid=C[c]
    else:
        if not (kinds-{'other','service'}):
            owner_of[cid]=None; rv(None,'customer_skipped',f'QuickBooks customer "{name}" has no cattle activity on invoices; no contact created',{'qb_customer_id':cid,'invoices':len(L)}); continue
        f,l=split(name); full=(f+' '+l).strip() if f else l
        oid=ulid(); newcontacts.append(dict(id=oid,name=full,first_name=f or None,last_name=l,notes=f'Added from QuickBooks customer #{cid} ({name}) on 2026-12-05.'))
        if name in SPEC: rv(oid,'possible_same_person',f'"{name}" in QuickBooks may be the same person as the existing contact "Sal Sponelli". Kept separate; merge if so.',{'qb_customer_id':cid})
    owner_of[cid]=oid; links.append(dict(id=ulid(),contact_id=oid,qb_customer_id=cid,qb_display_name=name))
ex=collections.defaultdict(list)
for r in db.one("select id,owner_id,tag_color,tag_number from animals where deleted_at is null and owner_id is not null"): ex[r['owner_id']].append(r)
events=[]; newanimals=[]; stats=collections.Counter()
for (cid,name),L in cust.items():
    oid=owner_of.get(cid)
    if not oid: continue
    amap={}; tagrecs=collections.defaultdict(lambda:{'dates':[],'colors':collections.Counter(),'breeds':collections.Counter()})
    evs=[]
    for i in sorted(L,key=lambda x:x['date']):
        if i['voided']: stats['voided_invoices_skipped']+=1; continue
        for l in i['lines']:
            for e in l.get('events',[]):
                if e['kind']=='other' and (e.get('note') or '').strip().lower().startswith('discount'): continue
                evs.append((i,l,e))
                if e['kind'] in('ai','not_bred'):
                    t=(e.get('tag_number') or '').strip().lstrip('#').strip()
                    if t:
                        k=((e.get('tag_color') or '').lower() or None,t.lower())
                        tr=tagrecs[k]; tr['t']=t; tr['dates'].append(okdate(e.get('date')) or i['date'])
                        if e.get('color'): tr['colors'][e['color']]+=1
                        if e.get('breed'): tr['breeds'][e['breed']]+=1
    for k,tr in tagrecs.items():
        match=[a for a in ex[oid] if (a['tag_number'] or '').lower()==k[1] and (not k[0] or not a['tag_color'] or a['tag_color'].lower()==k[0])]
        if match: amap[k]=match[0]['id']; stats['animals_matched_existing']+=1; continue
        aid=ulid(); amap[k]=aid; ds=sorted(tr['dates'])
        col=tr['colors'].most_common(1)[0][0] if len(tr['colors'])==1 else None
        br=tr['breeds'].most_common(1)[0][0] if len(tr['breeds'])==1 else None
        newanimals.append(dict(id=aid,owner_id=oid,tag_color=k[0],tag_number=tr['t'],color=col,breed=br,
            notes=f'Built from QuickBooks invoices (not seen live). Bred {len(ds)} time(s) between {ds[0]} and {ds[-1]}. Color and age unknown.'))
        if int(ds[-1][:4])-int(ds[0][:4])>=6: rv(oid,'tag_reused',f'Tag {tr["t"]} for {name} appears from {ds[0]} to {ds[-1]}. One cow, or a tag reused on different cows?',{'tag':tr['t'],'dates':ds},animal=aid)
        if re.search(r'[a-z]$',k[1]): rv(oid,'odd_tag',f'Tag "{tr["t"]}" for {name} has a letter on it. Color tag or part of the number?',{'tag':tr['t']},animal=aid)
    nums={k[1] for k in tagrecs}
    for t in nums:
        for u in nums:
            if t<u and (t.lstrip('0')==u.lstrip('0') or (len(u)==len(t)+1 and u.endswith(t))):
                rv(oid,'possible_same_animal',f'{name}: tags "{t}" and "{u}" may be the same cow.',{'tags':[t,u]})
    anon=0
    for i,l,e in evs:
        aid=None
        if e['kind'] in('ai','not_bred'):
            t=(e.get('tag_number') or '').strip().lstrip('#').strip()
            if t: aid=amap[((e.get('tag_color') or '').lower() or None,t.lower())]
            else: anon+=1
        d=okdate(e.get('date')) if e['kind']!='stay' else okdate(e.get('arrived'))
        unc=bool(e.get('uncertain'))
        if e.get('date') and not d and e['kind']!='stay': unc=True
        det={k:v for k,v in e.items() if k not in('kind','uncertain','note')}
        ev=dict(id=ulid(),owner_id=oid,animal_id=aid,kind=e['kind'],event_date=d,invoice_date=i['date'],details=det,qb_invoice_id=i['qb_id'],qb_doc_number=i['doc'],qb_line=l['n'],source_text=l['text'] or None,uncertain=unc,note=(e.get('note') or None))
        events.append(ev); stats['ev_'+e['kind']]+=1
        if unc: rv(oid,'uncertain_event',f'{name}, invoice {i["doc"]} line {l["n"]}: {e.get("note") or "date or detail unclear"}',{'kind':e['kind'],'text':l['text']},inv_id=i['qb_id'])
    if anon: rv(oid,'unidentified_breedings',f'{name}: {anon} A.I. breedings name no tag. Recorded on the owner only.',{'count':anon})
print('contacts new',len(newcontacts),'links',len(links),'animals new',len(newanimals),'events',len(events),'review',len(review),dict(stats))
print(collections.Counter(r['kind'] for r in review))
if not APPLY: sys.exit()
q=[]
def ins(sql,rows):
    for i in range(0,len(rows),300): q.append((sql,[json.dumps(rows[i:i+300])]))
base="$1::jsonb"
ins(f"""insert into contacts(id,property_id,created_at,updated_at,name,first_name,last_name,tags,phones,emails,notes)
 select x.id,'{PROP}','{NOW}','{NOW}',x.name,x.first_name,x.last_name,array['customer'],'[]'::jsonb,'[]'::jsonb,x.notes from jsonb_to_recordset({base}) x(id text,name text,first_name text,last_name text,notes text)""",newcontacts)
ins(f"""insert into qb_customer_links(id,property_id,created_at,updated_at,contact_id,qb_customer_id,qb_display_name,import_batch)
 select x.id,'{PROP}','{NOW}','{NOW}',x.contact_id,x.qb_customer_id,x.qb_display_name,'{BATCH}' from jsonb_to_recordset({base}) x(id text,contact_id text,qb_customer_id text,qb_display_name text)""",links)
ins(f"""insert into animals(id,property_id,created_at,updated_at,species,tag_number,tag_color,color,breed,sex,dob_is_estimate,status,ownership,owner_id,safety_level,photo_keys,notes)
 select x.id,'{PROP}','{NOW}','{NOW}','cattle',x.tag_number,x.tag_color,x.color,x.breed,'female',false,'departed','client',x.owner_id,1,'{{}}',x.notes from jsonb_to_recordset({base}) x(id text,owner_id text,tag_color text,tag_number text,color text,breed text,notes text)""",newanimals)
ins(f"""insert into herd_history_events(id,property_id,created_at,updated_at,owner_id,animal_id,kind,event_date,invoice_date,details,qb_invoice_id,qb_doc_number,qb_line,source_text,uncertain,note,import_batch)
 select x.id,'{PROP}','{NOW}','{NOW}',x.owner_id,x.animal_id,x.kind,x.event_date::timestamptz,x.invoice_date::timestamptz,x.details,x.qb_invoice_id,x.qb_doc_number,x.qb_line,x.source_text,x.uncertain,x.note,'{BATCH}' from jsonb_to_recordset({base}) x(id text,owner_id text,animal_id text,kind text,event_date text,invoice_date text,details jsonb,qb_invoice_id text,qb_doc_number text,qb_line int,source_text text,uncertain boolean,note text)""",events)
ins(f"""insert into history_review_items(id,property_id,created_at,updated_at,owner_id,animal_id,kind,summary,details,qb_invoice_id,import_batch)
 select x.id,'{PROP}','{NOW}','{NOW}',x.owner_id,x.animal_id,x.kind,x.summary,x.details,x.qb_invoice_id,'{BATCH}' from jsonb_to_recordset({base}) x(id text,owner_id text,animal_id text,kind text,summary text,details jsonb,qb_invoice_id text)""",review)
rows=[dict(id=ulid(),entity='contact',entity_id=c['id']) for c in newcontacts]+[dict(id=ulid(),entity='animal',entity_id=a['id']) for a in newanimals]
ins(f"""insert into qb_import_rows(id,property_id,created_at,updated_at,entity,entity_id,import_batch)
 select x.id,'{PROP}','{NOW}','{NOW}',x.entity,x.entity_id,'{BATCH}' from jsonb_to_recordset({base}) x(id text,entity text,entity_id text)""",rows)
r=db.run(q); print('applied',len(r['results']),'statements in one transaction')
