import json,collections,re,sys
inv=json.load(open('all.json')); C=json.load(open('contacts.json'))
def norm(n):
    if ',' in n:
        l,f=n.split(',',1); n=f.strip()+' '+l.strip()
    return re.sub(r'[^a-z ]','',n.lower().replace(' and ',' & ')).strip()
OVR={'Lacy, Robert':'Robby Lacy','Horton, Dan and Jancie':'DJ Horton','Hoffman, John':'John (Rusty) Hoffman'}
cn={norm(k):k for k in C}
def contact_for(name):
    if name in OVR: return OVR[name]
    k=norm(name)
    if k in cn: return cn[k]
    last=k.split()[-1]
    c=[v for kk,v in cn.items() if kk.split()[-1]==last and kk[0]==k[0]]
    return c[0] if len(c)==1 else None
def tagkey(e):
    t=(e.get('tag_number') or '').strip().lstrip('#').strip()
    if not t: return None
    return ((e.get('tag_color') or '').lower() or None, t.lower())
def plan(filter_fn=lambda c:True):
    owners=collections.defaultdict(lambda:{'inv':0,'animals':collections.OrderedDict(),'events':[],'anon':0})
    for i in sorted(inv,key=lambda x:x['date']):
        o=owners[(i['customer_id'],i['customer'])]; o['inv']+=1
        for l in i['lines']:
            for e in l.get('events',[]):
                rec={'inv':i['qb_id'],'doc':i['doc'],'line':l['n'],'date':e.get('date') or i['date'],'e':e}
                if e['kind'] in('ai','not_bred'):
                    k=tagkey(e)
                    if k:
                        a=o['animals'].setdefault(k,{'first':rec['date'],'last':rec['date'],'colors':set(),'breeds':set(),'n':0,'years':set()})
                        a['last']=rec['date'];a['n']+=1;a['years'].add(rec['date'][:4])
                        if e.get('color'):a['colors'].add(e['color'])
                        if e.get('breed'):a['breeds'].add(e['breed'])
                        rec['k']=k
                    else: o['anon']+=1
                o['events'].append(rec)
    return owners
if __name__=='__main__':
    ow=plan()
    for name in sys.argv[1:]:
        for (cid,n),o in ow.items():
            if n==name:
                print(n,'->',contact_for(n),'invoices',o['inv'],'events',len(o['events']),'anon AI',o['anon'])
                print(collections.Counter(r['e']['kind'] for r in o['events']))
                for k,a in o['animals'].items(): print('  animal',k,a['first'],a['last'],'AIs',a['n'],sorted(a['years']),a['colors'],a['breeds'])
