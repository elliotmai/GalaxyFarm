"""Ad-hoc helper for the QuickBooks import. READ THIS FIRST.

Since 2026-12-24 the real farm data lives in Supabase (Hive's project, schema
`galaxyfarm`), not Neon. The URL below is the OLD Neon production branch: it is
frozen read-only and only good for reading the pre-move backup. Writes here
fail on purpose. To import or sync, run the same SQL against Supabase (project
fcjiummxpacwriwopcho, qualify tables as galaxyfarm.<table>) through the Supabase
connector's execute_sql, and keep the backup-table + import_batch habits from
SPEC.md. Supabase has no password-over-HTTPS SQL endpoint like Neon's /sql.
"""
import json,urllib.request
CS=open('/home/user/qb-import/.cs').read().strip()
URL='https://ep-hidden-king-ayr8l0oz-pooler.c-5.us-east-2.aws.neon.tech/sql'
def run(queries):
    body=json.dumps({'queries':[{'query':q,'params':p} for q,p in queries]} if isinstance(queries,list) else queries).encode()
    r=urllib.request.Request(URL,body,{'Neon-Connection-String':CS,'Content-Type':'application/json'})
    try: return json.load(urllib.request.urlopen(r,timeout=120))
    except urllib.error.HTTPError as e: raise SystemExit(e.read().decode()[:800])
def one(q,p=()): return run({'query':q,'params':list(p)})['rows']
