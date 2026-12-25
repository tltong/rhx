#!/usr/bin/env python3
"""Trusted release controller: validate exact candidate/targets, inspect live components."""
import argparse, datetime as dt, json, os, pathlib, re, subprocess, sys, urllib.request, urllib.error
PROJECT = 'readyherox'
RUNTIME = '788606405643-compute@developer.gserviceaccount.com'
MAIN_RECOVERY = 'f73a5be6f93fc5f81b087bd84ef1e38991480af3'
ROOT = pathlib.Path(os.environ.get('RHX_CANDIDATE_DIR', '.')).resolve()
TARGET = re.compile(r'hosting|firestore:rules|firestore:indexes|functions:(?:default|paddleocr):[A-Za-z][A-Za-z0-9_]{0,127}')
SHA = re.compile(r'[0-9a-f]{40}')

def targets(raw):
    names = raw.split(',')
    if not names or len(names) != len(set(names)) or not all(TARGET.fullmatch(n) for n in names):
        raise ValueError('Use named, unique Hosting, Firestore rules/indexes, or individual function targets; no whole-codebase deployment.')
    if any(n.startswith('functions:paddleocr:') and n != 'functions:paddleocr:extractPaddleOcrText' for n in names):
        raise ValueError('Unexpected PaddleOCR export.')
    return names

def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args], text=True).strip()

def gh(path):
    return json.loads(subprocess.check_output(['gh', 'api', path], text=True))

def verify_changes(base, candidate, names):
    if base == candidate: return
    changed = git('diff', '--name-only', base, candidate).splitlines()
    if any(p.startswith('public/') for p in changed) and 'hosting' not in names:
        raise ValueError('Hosting changes require a Hosting target.')
    if 'firestore.rules' in changed and 'firestore:rules' not in names:
        raise ValueError('Changed Firestore rules must be included.')
    if 'firestore.indexes.json' in changed and 'firestore:indexes' not in names:
        raise ValueError('Changed Firestore indexes must be included.')
    if any(p.startswith('functions/paddleocr/') for p in changed) and not any(t.startswith('functions:paddleocr:') for t in names):
        raise ValueError('Changed PaddleOCR code requires its named target.')
    if any(p.startswith('functions/') and not p.startswith('functions/paddleocr/') for p in changed) and not any(t.startswith('functions:default:') for t in names):
        raise ValueError('Changed Node Functions code requires named affected functions.')
    if any(p in ['firebase.json', '.firebaserc'] for p in changed):
        raise ValueError('Firebase target or deployment configuration changes require separate review before production.')

def validate():
    base, candidate, pr = [os.environ.get(k, '') for k in ('RHX_BASE','RHX_CANDIDATE','RHX_PR')]
    if not SHA.fullmatch(base) or not SHA.fullmatch(candidate) or not re.fullmatch(r'[1-9][0-9]*', pr): raise ValueError('Exact SHA, base SHA and PR number required.')
    names = targets(os.environ['RHX_TARGETS'])
    if git('rev-parse','HEAD') != candidate: raise ValueError('Wrong candidate checkout.')
    if gh('repos/tltong/rhx/git/ref/heads/main')['object']['sha'] != base: raise ValueError('Main moved; rebase and retest before release.')
    p = gh(f'repos/tltong/rhx/pulls/{pr}')
    if p['base']['ref'] != 'main' or p['head']['repo']['id'] != 1296445391: raise ValueError('Wrong PR scope.')
    if base == candidate:
        if candidate != MAIN_RECOVERY or pr != '4' or not p['merged'] or p['merge_commit_sha'] != candidate or names != ['hosting']:
            raise ValueError('Only the previously approved, already-merged Hosting recovery is accepted without a new candidate.')
        tested = p['head']['sha']
        if git('rev-parse', tested+'^{tree}') != git('rev-parse',candidate+'^{tree}'): raise ValueError('Recovery tree differs from CI-tested tree.')
    else:
        if p['state'] != 'open' or p['merged'] or p['draft'] or p['head']['sha'] != candidate or p['base']['sha'] != base:
            raise ValueError('PR must be open, ready for review, exact candidate and current base.')
        subprocess.check_call(['git','-C',str(ROOT),'merge-base','--is-ancestor',base,candidate])
        tested = candidate
        verify_changes(base,candidate,names)
    runs = gh(f'repos/tltong/rhx/actions/workflows/demo-tests.yml/runs?head_sha={tested}&event=pull_request&per_page=100')['workflow_runs']
    if not any(r['head_sha']==tested and r['status']=='completed' and r['conclusion']=='success' and (not r.get('pull_requests') or any(x.get('number')==int(pr) for x in r.get('pull_requests',[]))) for r in runs):
        raise ValueError('No successful Demo tests run for this exact PR and candidate SHA.')
    print(f'Validated exact release {candidate}, main base {base}, PR {pr}, targets {",".join(names)}.')

def request(url, body=None, auth=True):
    headers = {'Cache-Control':'no-cache'}
    if auth: headers['Authorization'] = 'Bearer '+os.environ['RHX_ACCESS_TOKEN']
    if body is not None: headers['Content-Type']='application/json'
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as result: return result.read()

def api(url, body=None): return json.loads(request(url, body))
def pages(url, key):
    result=[]
    while True:
        response=api(url)
        result.extend(response.get(key,[]))
        token=response.get('nextPageToken')
        if not token: return result
        import urllib.parse
        url=url.split('&pageToken=')[0]+'&pageToken='+urllib.parse.quote(token,safe='')

def permission_check():
    permissions = ['firebasehosting.sites.update','cloudfunctions.functions.list','cloudfunctions.functions.create','cloudfunctions.functions.get','cloudfunctions.functions.update','cloudfunctions.functions.delete','cloudfunctions.operations.get','cloudfunctions.functions.setIamPolicy','run.services.get','run.services.setIamPolicy','datastore.indexes.list','datastore.indexes.create','datastore.indexes.update','datastore.indexes.delete','firebaserules.releases.create','firebaserules.releases.update','firebaserules.rulesets.create','firebaserules.rulesets.test','cloudscheduler.jobs.create','cloudscheduler.jobs.update','secretmanager.versions.get','secretmanager.secrets.getIamPolicy']
    actual=api(f'https://cloudresourcemanager.googleapis.com/v1/projects/{PROJECT}:testIamPermissions',{'permissions':permissions}).get('permissions',[])
    missing=set(permissions)-set(actual)
    if missing: raise ValueError('Missing deployment permissions: '+', '.join(sorted(missing)))
    runtime=api(f'https://iam.googleapis.com/v1/projects/{PROJECT}/serviceAccounts/{RUNTIME}:testIamPermissions',{'permissions':['iam.serviceAccounts.actAs']})
    if 'iam.serviceAccounts.actAs' not in runtime.get('permissions',[]): raise ValueError('Missing scoped runtime actAs.')
    # This is exactly the compatibility check used by Firebase CLI 15.34.
    try:
        appspot=api(f'https://iam.googleapis.com/v1/projects/{PROJECT}/serviceAccounts/{PROJECT}@appspot.gserviceaccount.com:testIamPermissions',{'permissions':['iam.serviceAccounts.actAs']})
    except urllib.error.HTTPError as e:
        if e.code != 404: raise
    else:
        if 'iam.serviceAccounts.actAs' not in appspot.get('permissions',[]): raise ValueError('Firebase CLI default App Engine account compatibility check failed.')
    api(f'https://firebaserules.googleapis.com/v1/projects/{PROJECT}/releases/cloud.firestore')
    print('Deployment permission check passed. No resource writes performed.')

def check_hosting():
    paths={'index.html','features/guardian/pages/sign_in/sign_in.html','features/guardian/pages/sign_up/sign_up.html','features/student/pages/sign_in/sign_in.html','features/question/pages/admin/visual_question_bank.html'}
    base=os.environ['RHX_BASE']; candidate=os.environ['RHX_CANDIDATE']
    for path in git('diff','--name-only',base,candidate,'--','public/').splitlines():
        if (ROOT/path).is_file(): paths.add(path.removeprefix('public/'))
    import urllib.parse
    for path in sorted(paths):
        expected=(ROOT/'public'/path).read_bytes()
        actual=request('https://readyherox.web.app/'+urllib.parse.quote(path)+'?release='+candidate,auth=False)
        if actual!=expected: raise ValueError('Live Hosting mismatch: '+path)
    print(f'Hosting checked: {len(paths)} live files matched the approved candidate.')

def check_rules():
    release=api(f'https://firebaserules.googleapis.com/v1/projects/{PROJECT}/releases/cloud.firestore')
    rules=api('https://firebaserules.googleapis.com/v1/'+release['rulesetName'])
    content=(ROOT/'firestore.rules').read_text()
    if not any(f.get('content')==content for f in rules['source']['files']): raise ValueError('Published Firestore rules differ from candidate.')
    print('Published Firestore rules match candidate.')

def check_functions(names, started):
    latest=pages(f'https://cloudfunctions.googleapis.com/v2/projects/{PROJECT}/locations/-/functions?pageSize=100','functions')
    for target in names:
        name=target.split(':')[-1]
        found=[f for f in latest if f['name'].split('/')[-1]==name]
        if len(found)!=1: raise ValueError('Missing or ambiguous deployed function: '+name)
        f=found[0]
        if f.get('state')!='ACTIVE' or f.get('serviceConfig',{}).get('serviceAccountEmail')!=RUNTIME or not f.get('buildConfig',{}).get('serviceAccount','').endswith('/'+RUNTIME):
            raise ValueError('Function is not active with expected runtime: '+name)
        updated=dt.datetime.fromisoformat(f['updateTime'].replace('Z','+00:00'))
        if updated < dt.datetime.fromisoformat(started.replace('Z','+00:00')): raise ValueError('Function has not updated in this release: '+name)
    print(f'Confirmed {len(names)} function deployment(s) ACTIVE, updated and using the intended runtime.')

def check_indexes():
    # The configured index set can contain auto-appended __name__ fields. CLI's successful deploy is the first check.
    items=pages(f'https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/collectionGroups/-/indexes?pageSize=100','indexes')
    config=json.loads((ROOT/'firestore.indexes.json').read_text())
    for wanted in config['indexes']:
        found=[]
        for i in items:
            if i['name'].split('/collectionGroups/')[1].split('/')[0] != wanted['collectionGroup'] or i['queryScope']!=wanted['queryScope']: continue
            fields=i['fields']; wf=wanted['fields']
            if wf==fields or (len(fields)==len(wf)+1 and fields[-1]['fieldPath']=='__name__' and fields[:-1]==wf): found.append(i)
        if not any(i.get('state')=='READY' for i in found): raise ValueError('Index not yet READY: '+wanted['collectionGroup']+'; leave main unchanged and recheck readiness.')
    import urllib.parse
    for wanted in config.get('fieldOverrides',[]):
        cg=urllib.parse.quote(wanted['collectionGroup'], safe='')
        field=urllib.parse.quote(wanted['fieldPath'], safe='')
        state=api(f'https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/collectionGroups/{cg}/fields/{field}')
        indexes=state.get('indexConfig',{}).get('indexes',[])
        actual=[]
        for i in indexes:
            if i.get('state') not in (None,'READY'): raise ValueError('Field index not READY: '+wanted['fieldPath'])
            for f in i.get('fields',[]):
                if f.get('fieldPath')==wanted['fieldPath']:
                    actual.append({'queryScope':i['queryScope'], **{k:v for k,v in f.items() if k in ('order','arrayConfig')}})
        canonical=lambda rows: sorted(json.dumps(x,sort_keys=True) for x in rows)
        if canonical(wanted['indexes'])!=canonical(actual): raise ValueError('Field index override mismatch: '+wanted['fieldPath'])
    print('All configured composite indexes and single-field overrides verified.')

def main():
    p=argparse.ArgumentParser();p.add_argument('action',choices=['validate','permissions','hosting','rules','functions','indexes']);p.add_argument('--started');a=p.parse_args()
    if a.action=='validate':validate()
    elif a.action=='permissions':permission_check()
    elif a.action=='hosting':check_hosting()
    elif a.action=='rules':check_rules()
    elif a.action=='functions':check_functions([t for t in targets(os.environ['RHX_TARGETS']) if t.startswith('functions:')],a.started)
    elif a.action=='indexes':check_indexes()
if __name__=='__main__':
    try: main()
    except urllib.error.HTTPError as e: sys.exit(f'Cloud API request failed: HTTP {e.code}.')
    except (ValueError,KeyError,subprocess.CalledProcessError) as e: sys.exit(str(e))
