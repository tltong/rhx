#!/usr/bin/env python3
"""Create-only, six-row pilot for verified trilingual Drive questions. No tracker writes."""
import hashlib, importlib.util, io, json, os, re, sys, unicodedata, urllib.parse as up, urllib.request as ur, urllib.error as ue, uuid
from PIL import Image
spec=importlib.util.spec_from_file_location('access',os.path.join(os.path.dirname(__file__),'check-dot-question-import-access.py'))
access=importlib.util.module_from_spec(spec);spec.loader.exec_module(access)
Failure=access.Failure
require=access.require
ID=access.ID
BASE='https://firestore.googleapis.com/v1/projects/readyherox/databases/(default)/documents/'
BUCKET='readyherox.firebasestorage.app'
GCS='https://storage.googleapis.com/storage/v1/b/'+BUCKET+'/o/'
UPLOAD='https://storage.googleapis.com/upload/storage/v1/b/'+BUCKET+'/o'
LANGS=('Chinese','Bahasa Malaysia','Tamil')
SUBJECTS={'Mathematics':{'Chinese':{'数学'},'Bahasa Malaysia':{'matematik'},'Tamil':{'கணிதம்'}},'Science':{'Chinese':{'科学'},'Bahasa Malaysia':{'sains'},'Tamil':{'அறிவியல்'}}}

def norm(x): return unicodedata.normalize('NFKC',x).strip().casefold()
def sha(b): return hashlib.sha256(b).hexdigest()
def digest(data): return sha(json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode())
def encoded(id): return up.quote(id,safe="-_.!~*'()")
def urlpath(path): return '/'.join(up.quote(x,safe='') for x in path.split('/'))
def safe_segment(s): require(isinstance(s,str) and s and '/' not in s and '\\' not in s and s not in ('.','..'),'Invalid database reference.'); return s

def request(url,token,stage,method='GET',body=None,ctype='application/json',allowed=(),maxsize=18_000_000):
    headers={'Authorization':'Bearer '+token}
    if body is not None: headers['Content-Type']=ctype
    try:
        with ur.urlopen(ur.Request(url,data=body,headers=headers,method=method),timeout=60) as r:
            out=r.read(maxsize+1);require(len(out)<=maxsize,stage+': response too large.');return r.status,out
    except ue.HTTPError as e:
        if e.code in allowed:return e.code,b''
        raise Failure(f'{stage}: HTTP {e.code}.') from None
    except ue.URLError: raise Failure(stage+': network error; reconcile before retrying.') from None

def api(url,token,stage,**kw):
    status,body=request(url,token,stage,**kw)
    return status,json.loads(body) if body else None

def fs_scalar(v):
    if v is None:return {'nullValue':None}
    if isinstance(v,bool):return {'booleanValue':v}
    if isinstance(v,str):return {'stringValue':v}
    if isinstance(v,int):return {'integerValue':str(v)}
    if isinstance(v,dict):return {'mapValue':{'fields':{k:fs_scalar(x) for k,x in v.items()}}}
    raise Failure('Unsupported field type.')

def unscalar(v):
    if 'nullValue' in v:return None
    if 'integerValue' in v:return int(v['integerValue'])
    if 'stringValue' in v:return v['stringValue']
    if 'booleanValue' in v:return v['booleanValue']
    if 'doubleValue' in v:return v['doubleValue']
    if 'timestampValue' in v:return v['timestampValue']
    if 'arrayValue' in v:return [unscalar(i) for i in v['arrayValue'].get('values',[])]
    if 'mapValue' in v:return {k:unscalar(x) for k,x in v['mapValue'].get('fields',{}).items()}
    raise Failure('Unsupported Firestore value in selected fields.')

def record(doc):return {k:unscalar(x) for k,x in doc.get('fields',{}).items()}
def doc_id(doc):return safe_segment(doc['name'].split('/')[-1])
def doc_get(path,token,stage):
    status,x=api(BASE+urlpath(path),token,stage,allowed=(404,))
    return None if status==404 else x

def list_docs(path,token,stage,fields=None):
    params=[('pageSize','100')]+[('mask.fieldPaths',f) for f in fields or []];out=[]
    while True:
        _,doc=api(BASE+urlpath(path)+'?'+up.urlencode(params),token,stage)
        out.extend(doc.get('documents',[]));page=doc.get('nextPageToken')
        if not page: return out
        require(len(out)<=5000,stage+': bounded pilot list exceeded.')
        params=[p for p in params if p[0]!='pageToken']+[('pageToken',page)]

def parse_rows(raw):
    ids=raw.split(',');require(len(ids)==3 and len(set(ids))==3 and all(re.fullmatch(r'Q\d{3,}',i) for i in ids),'Exactly three distinct row IDs per subject required.');return ids

def verify_png(b):
    require(len(b)<=12*1024*1024,'Visual exceeds PNG limit.')
    Image.MAX_IMAGE_PIXELS=16_777_216
    with Image.open(io.BytesIO(b)) as im:
        require(im.format=='PNG' and im.width*im.height<=16_777_216 and getattr(im,'n_frames',1)==1,'Invalid PNG format or dimensions.');im.verify()
    with Image.open(io.BytesIO(b)) as im: im.load()

def text(v,maxlen=10000):
    require(isinstance(v,str) and v.strip() and len(v.strip())<=maxlen,'Invalid question text field.');return v.strip()

def load_pair(folder,token):
    q=up.urlencode({'q':f"'{folder}' in parents and trashed = false",'fields':'nextPageToken,files(id,name,mimeType,parents,size)','pageSize':10})
    data=access.api(access.DRIVE+'files?'+q,token,'Question file list'); fs=data.get('files',[])
    require(len(fs)==2 and not data.get('nextPageToken'),'Question folder does not contain exactly two files.')
    by={f['name']:f for f in fs};require(set(by)=={'question.json','photo.png'},'Question files missing.')
    ret=[]
    for name,mime,maxsize in [('question.json','application/json',100000),('photo.png','image/png',12*1024*1024)]:
        f=by[name];require(ID.fullmatch(f['id']) and f['mimeType']==mime and folder in f.get('parents',[]),'Unexpected question file.')
        ret.append(access.get(access.DRIVE+'files/'+f['id']+'?alt=media',token,'Read selected question file',maxsize))
    verify_png(ret[1]);return ret

def read_family(subject,config,ids,token):
    root,tracker=config['folder'],config['tracker']
    # All selected row IDs are explicit; bounded tracker range is calculated from maximum row ID plus header.
    maxrow=max(int(x[1:]) for x in ids)+1
    require(maxrow<=10000,'Pilot tracker range exceeds cap.')
    # Read full range to find unique row IDs; row order may have changed.
    rang=up.quote(f'Questions!A1:O{maxrow+20}',safe='')
    data=access.api(access.SHEETS+tracker+'/values/'+rang,token,subject+' tracker read')
    rows=data['values'];require(rows[0][0]=='ID','Tracker header changed.')
    found=[]
    for qid in ids:
        matches=[r for r in rows[1:] if r and r[0]==qid];require(len(matches)==1,f'{subject} {qid}: row missing or duplicated.')
        r=matches[0];require(len(r)>=14 and r[2]=='Primary · Year 4' and r[3]==subject and r[4] in LANGS and r[6] in ('Easy','Medium','Hard') and r[7]=='MCQ' and r[5].startswith('01 '),f'{subject} {qid}: unsuitable row.')
        folder=access.folder_from_link(r[11]); f=access.file_meta(folder,token,'Selected question folder')
        require(f['name']==qid and f['mimeType']==access.FOLDER,'Tracker ID/folder mismatch.')
        access.validate_path(folder,root,token,'Selected folder ancestry')
        jb,png=load_pair(folder,token);draft=json.loads(jb);opts=draft.get('options',{})
        require(set(opts)==set('ABCD'),'Four options required.')
        options={k.lower():text(v) for k,v in opts.items()}
        require(len(set(norm(v) for v in options.values()))==4,'Duplicate options.')
        correct=text(draft.get('correct_option'),1).lower();require(correct in options,'Answer not among options.')
        meta={'subject':subject,'id':qid,'language':r[4],'topic':r[5],'difficulty':r[6],'shared':r[13],'folder':folder,'json_sha':sha(jb),'png_sha':sha(png)}
        found.append({'meta':meta,'tracker':tracker,'png':png,'q':dict(questionText=text(draft.get('question')),options=options,correctAnswer=correct,group='assessment',hasDiagram=True,explanation=text(draft.get('explanation')),difficulty=r[6].lower(),specialInstruction='',sourceId=f'drive:{tracker}:{qid}'),'description':text(draft.get('photo_description'),4000),'status':r[14] if len(r)>14 else ''})
    require(set(x['meta']['language'] for x in found)==set(LANGS) and len(set(x['meta']['shared'] for x in found))==1 and len(set(x['meta']['difficulty'] for x in found))==1,'Selected rows must form one matched trilingual family.')
    return found

def language_matches(tracker,backend):
    return norm(tracker)==norm(backend) or (tracker=='Bahasa Malaysia' and norm(backend)=='bahasa melayu')
def subject_name(x):return norm(re.sub(r'\s*\((?:Mathematics|Maths|Science)\)\s*$','',x,flags=re.I))
def topic_name(x):return norm(re.sub(r'^\s*0?\d{1,2}[.\s:、-]+','',x))

def map_candidate(item,syllabuses,token):
    m=item['meta']; matched=[]
    for d in syllabuses:
        a=record(d)
        if a.get('active') is not True or a.get('year')!=4 or norm(a.get('level',''))!='primary' or norm(a.get('country',''))!='malaysia':continue
        if subject_name(a.get('subject','')) not in SUBJECTS[m['subject']][m['language']]:continue
        languages=[l for l in a.get('languages',[]) if language_matches(m['language'],l)]
        if len(languages)==1:matched.append((doc_id(d),languages[0]))
    require(len(matched)==1,f'{m["subject"]} {m["language"]}: active syllabus mapping not unique.')
    sid,lang=matched[0];ts=list_docs('syllabuses/'+sid+'/topics',token,'Syllabus topic mapping',['topicName','assessmentFrameworkIds'])
    selected=[t for t in ts if topic_name(record(t).get('topicName',''))==topic_name(m['topic'])]
    require(len(selected)==1,f'{m["subject"]} {m["language"]}: exact topic-name mapping not unique.')
    tid=doc_id(selected[0]); framework=record(selected[0]).get('assessmentFrameworkIds',{});require(framework,'Missing assessment framework mapping.')
    langid=encoded(norm(lang));route=f'questions/{sid}/topics/{tid}/languages/{langid}/diagramGroups'
    # Pilot deliberately requires the established question hierarchy, avoiding any parent writes.
    parents=[f'questions/{sid}',f'questions/{sid}/topics/{tid}',f'questions/{sid}/topics/{tid}/languages/{langid}',route+'/withDiagram']
    for p in parents: require(doc_get(p,token,'Pilot parent read') is not None,f'{m["subject"]} {m["language"]}: existing question parent missing.')
    item['q'].update(syllabusId=sid,topicId=tid,language=lang)
    item['route']=route+'/withDiagram/questionItems';item['other_route']=route+'/withoutDiagram/questionItems';item['id']='drive-'+sha(item['q']['sourceId'].encode());item['path']=item['route']+'/'+item['id'];item['storagePath']='mcq-question-images/'+m['png_sha']+'.png'

def preflight(item,token):
    q=item['q']; m=item['meta'];fields=['difficulty','sourceId','image','group']
    allrows=list_docs(item['route'],token,'Live visual group count',fields)+list_docs(item['other_route'],token,'Live nonvisual group count',fields)
    group=[d for d in allrows if norm(record(d).get('difficulty',''))==q['difficulty']]
    same=[d for d in allrows if record(d).get('sourceId')==q['sourceId']]
    require(len(same)<=1,f'{m["subject"]} {m["id"]}: duplicate source records already exist.')
    existing=doc_get(item['path'],token,'Check existing source record')
    if same:require(same[0]['name'].endswith('/'+item['path']) and existing is not None,'Source exists in different record; stop.')
    if existing:
        require(same and matches_record(record(existing),item),f'{m["subject"]} {m["id"]}: conflicting source record.')
    else:
        require(not same and len(group)<30,f'{m["subject"]} {m["id"]}: capped group already full or conflict.')
        require(norm(item.get('status',''))!='imported','Tracker already marked imported but matching record missing; reconcile instead.')
    print(f'{m["subject"]} {m["id"]} {m["language"]} {m["difficulty"]}: live group {len(group)}/30, '+('existing match' if existing else 'ready to create')+'.')
    return existing is not None

def matches_record(value,item):
    q=item['q']; img=value.get('image') or {}
    return all(value.get(k)==v for k,v in q.items()) and img.get('storagePath')==item['storagePath'] and img.get('description')==item['description'] and isinstance(img.get('url'),str) and img['url'].startswith('https://firebasestorage.googleapis.com/v0/b/'+BUCKET+'/o/')

def verify_image(item,token,create):
    path=item['storagePath']; objecturl=GCS+up.quote(path,safe='')
    status,meta=api(objecturl,token,'Check image object',allowed=(404,))
    if status==404:
        require(create,'Referenced image is absent.')
        boundary='rhx'+uuid.uuid4().hex;download_token=str(uuid.uuid4())
        attributes={'name':path,'contentType':'image/png','cacheControl':'private, max-age=31536000, immutable','metadata':{'firebaseStorageDownloadTokens':download_token}}
        meta_part=json.dumps(attributes).encode();payload=(f'--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'.encode()+meta_part+f'\r\n--{boundary}\r\nContent-Type: image/png\r\n\r\n'.encode()+item['png']+f'\r\n--{boundary}--\r\n'.encode())
        api(UPLOAD+'?'+up.urlencode({'uploadType':'multipart','ifGenerationMatch':'0','name':path}),token,'Create only PNG object',method='POST',body=payload,ctype='multipart/related; boundary='+boundary,allowed=(412,))
        _,meta=api(objecturl,token,'Read back image metadata')
    require(meta.get('name')==path and meta.get('contentType')=='image/png' and int(meta.get('size','0'))==len(item['png']),'Stored image metadata mismatch.')
    _,b=request(objecturl+'?alt=media',token,'Verify stored PNG bytes')
    require(sha(b)==item['meta']['png_sha'],'Stored image hash mismatch.')
    download_token=meta.get('metadata',{}).get('firebaseStorageDownloadTokens','').split(',')[0]
    require(re.fullmatch(r'[0-9a-fA-F-]{36}',download_token),'Missing or invalid Firebase image download token.')
    url='https://firebasestorage.googleapis.com/v0/b/'+BUCKET+'/o/'+up.quote(path,safe='')+'?alt=media&token='+up.quote(download_token,safe='')
    return dict(storagePath=path,url=url,description=item['description'])

def verify_public_image(value,item):
    # Only fetch the expected Firebase image URL, never an arbitrary destination from stored content.
    image=value['image']; url=image['url'];u=up.urlparse(url)
    require(u.scheme=='https' and u.netloc=='firebasestorage.googleapis.com' and up.unquote(u.path)==f'/v0/b/{BUCKET}/o/{item["storagePath"]}' and set(up.parse_qs(u.query))=={'alt','token'},'Unexpected saved Firebase image URL.')
    try:
        with ur.urlopen(ur.Request(url,headers={'Cache-Control':'no-cache'}),timeout=30) as response: b=response.read(12*1024*1024+1)
    except (ue.HTTPError,ue.URLError):raise Failure('Saved Firebase image could not be loaded.') from None
    require(sha(b)==item['meta']['png_sha'],'Saved public image bytes differ.')

def import_one(item,token):
    # Recheck live count and deterministic identity just before writing. No parent upserts or updates.
    exists=preflight(item,token);img=verify_image(item,token,not exists);q={**item['q'],'image':img,'firstUsedAt':None}
    if not exists:
        response,_=api(BASE+urlpath(item['route'])+'?'+up.urlencode({'documentId':item['id']}),token,'Create only question record',method='POST',body=json.dumps({'fields':{k:fs_scalar(v) for k,v in q.items()}}).encode(),allowed=(409,))
        created=response in (200,201)
    else:created=False
    actual=doc_get(item['path'],token,'Read back exact question document')
    require(actual is not None and matches_record(record(actual),item),'Read-back question did not match selected source.')
    verify_public_image(record(actual),item)
    print(f'VERIFIED {item["meta"]["subject"]} {item["meta"]["id"]} '+('created' if created else 'already-present')+' (record and PNG match).',flush=True)
    return created

def main():
    mode=os.environ['RHX_MODE'];require(mode in ('plan','pilot'),'Unsupported import mode.')
    cfg=access.validate_config(os.environ['RHX_IMPORT_DRIVE_CONFIG']); cloud=os.environ['RHX_CLOUD_TOKEN'];drive=os.environ['RHX_DRIVE_TOKEN']
    plan=[]
    for subject,var in [('Mathematics','RHX_MATH_ROWS'),('Science','RHX_SCIENCE_ROWS')]:plan.extend(read_family(subject,cfg[subject],parse_rows(os.environ[var]),drive))
    require(digest([x['meta'] for x in plan])==os.environ['RHX_EXPECTED_DIGEST'],'Selected source content or tracker metadata changed since independent review.')
    syllabuses=list_docs('syllabuses',cloud,'Read syllabus mapping',['country','level','year','subject','languages','active'])
    for item in plan:map_candidate(item,syllabuses,cloud);preflight(item,cloud)
    print('Verified exact six source rows, reviewed files, live syllabus/topic mappings and group caps.')
    if mode=='plan':print('Plan only. No question writes.');return
    created=sum(import_one(item,cloud) for item in plan)
    print(f'PILOT RESULT: {created} newly created; {len(plan)-created} already present; six verified record/image pairs. No tracker writes.')

if __name__=='__main__':
    try:main()
    except Failure as e:sys.exit(str(e))
    except Exception:sys.exit('Pilot stopped due to invalid data or unexpected response; inspect and reconcile before retry.')
