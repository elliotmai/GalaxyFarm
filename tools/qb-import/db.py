import json,urllib.request
CS=open('/home/user/qb-import/.cs').read().strip()
URL='https://ep-hidden-king-ayr8l0oz-pooler.c-5.us-east-2.aws.neon.tech/sql'
def run(queries):
    body=json.dumps({'queries':[{'query':q,'params':p} for q,p in queries]} if isinstance(queries,list) else queries).encode()
    r=urllib.request.Request(URL,body,{'Neon-Connection-String':CS,'Content-Type':'application/json'})
    try: return json.load(urllib.request.urlopen(r,timeout=120))
    except urllib.error.HTTPError as e: raise SystemExit(e.read().decode()[:800])
def one(q,p=()): return run({'query':q,'params':list(p)})['rows']
