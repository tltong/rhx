#!/usr/bin/env python3
"""Read-only live access smoke; never logs IDs, question content, tokens or metadata."""
import json, os, re, sys, urllib.parse, urllib.request, urllib.error

ID=re.compile(r'[A-Za-z0-9_-]{10,200}')
DRIVE='https://www.googleapis.com/drive/v3/'
SHEETS='https://sheets.googleapis.com/v4/spreadsheets/'
FIRESTORE='https://firestore.googleapis.com/v1/projects/readyherox/databases/(default)/documents/'
FOLDER='application/vnd.google-apps.folder'
SHEET='application/vnd.google-apps.spreadsheet'

class Failure(Exception): pass

def require(condition, message):
    if not condition: raise Failure(message)

def validate_config(raw):
    cfg=json.loads(raw)
    require(set(cfg)=={'Mathematics','Science'},'Expected exactly two configured subjects.')
    ids=[]
    for x in cfg.values():
        require(set(x)=={'folder','tracker'},'Unexpected private configuration fields.')
        for i in x.values():
            require(isinstance(i,str) and ID.fullmatch(i),'Invalid private source reference.')
            ids.append(i)
    require(len(set(ids))==4,'Source IDs must be distinct.')
    return cfg

def get(url, token, stage, max_bytes=5000000):
    req=urllib.request.Request(url,headers={'Authorization':'Bearer '+token})
    try:
        with urllib.request.urlopen(req,timeout=30) as r:
            data=r.read(max_bytes+1)
            require(len(data)<=max_bytes,f'{stage}: response too large.')
            return data
    except urllib.error.HTTPError as e: raise Failure(f'{stage}: HTTP {e.code}.') from None
    except urllib.error.URLError: raise Failure(f'{stage}: network unavailable.') from None

def api(url, token, stage):
    return json.loads(get(url,token,stage))

def file_meta(fid,token,stage):
    require(ID.fullmatch(fid),'Invalid file reference.')
    q=urllib.parse.urlencode({'fields':'id,name,mimeType,parents,trashed,size'})
    out=api(DRIVE+'files/'+fid+'?'+q,token,stage)
    require(out.get('id')==fid and not out.get('trashed'),f'{stage}: unexpected item.')
    return out

def folder_from_link(link):
    parsed=urllib.parse.urlparse(link)
    match=re.fullmatch(r'/drive/folders/([A-Za-z0-9_-]{10,200})/?',parsed.path)
    require(parsed.scheme=='https' and parsed.netloc=='drive.google.com' and match,'Tracker link must identify a Drive question folder.')
    return match.group(1)

def validate_path(folder, root, token, stage):
    # Confirm the tracker row's folder belongs to the configured subject tree.
    curr=folder; seen=set()
    for _ in range(10):
        require(curr not in seen,f'{stage}: cyclic folder hierarchy.')
        if curr==root: return
        seen.add(curr)
        meta=file_meta(curr,token,stage)
        require(meta['mimeType']==FOLDER and len(meta.get('parents',[]))==1,f'{stage}: invalid parent folder.')
        curr=meta['parents'][0]
    raise Failure(f'{stage}: sample folder lies outside its configured subject.')

def check_pair(folder, token, label):
    q=urllib.parse.urlencode({'q':f"'{folder}' in parents and trashed = false",'fields':'nextPageToken,files(id,name,mimeType,parents,size)','pageSize':20})
    data=api(DRIVE+'files?'+q,token,label+' list question files')
    files=data.get('files',[])
    require(not data.get('nextPageToken') and len(files)==2,label+': expected just a photo and question JSON.')
    f={x['name']:x for x in files}
    require(set(f)=={'photo.png','question.json'},label+': wrong question files.')
    for name,mime in [('photo.png','image/png'),('question.json','application/json')]:
        require(f[name]['mimeType']==mime and folder in f[name].get('parents',[]) and ID.fullmatch(f[name]['id']),label+': file mismatch.')
    image=get(DRIVE+'files/'+f['photo.png']['id']+'?alt=media',token,label+' read PNG')
    require(image.startswith(b'\x89PNG\r\n\x1a\n') and image.endswith(b'IEND\xaeB`\x82'),label+': invalid PNG.')
    question=json.loads(get(DRIVE+'files/'+f['question.json']['id']+'?alt=media',token,label+' read JSON',100000))
    require(all(k in question for k in ['question','photo_description','options','correct_option','explanation']),label+': question format mismatch.')
    require(set(question['options'])==set('ABCD') and question['correct_option'] in 'ABCD',label+': invalid choices.')

def check_subject(label, config, token):
    root,tracker=config['folder'],config['tracker']
    r=file_meta(root,token,label+' folder metadata')
    require(r['mimeType']==FOLDER and r['name']==label,label+': subject folder mismatch.')
    t=file_meta(tracker,token,label+' tracker metadata')
    require(t['mimeType']==SHEET and t['name']=='Question Tracker' and root in t.get('parents',[]),label+': tracker is not in subject folder.')
    rang=urllib.parse.quote('Questions!A1:O20',safe='')
    data=api(SHEETS+tracker+'/values/'+rang,token,label+' Sheets read')
    rows=data.get('values',[])
    require(len(rows)>1 and len(rows[0])>=14 and rows[0][0]=='ID',label+': tracker header mismatch.')
    sample=next((r for r in rows[1:] if len(r)>=12 and re.fullmatch(r'Q[0-9]{3,}',r[0]) and r[3]==label and r[11].startswith('https://drive.google.com/drive/folders/')),None)
    require(sample is not None,label+': no suitable question row.')
    question_folder=folder_from_link(sample[11])
    meta=file_meta(question_folder,token,label+' question folder')
    require(meta['name']==sample[0] and meta['mimeType']==FOLDER,label+': tracker/question folder mismatch.')
    validate_path(question_folder,root,token,label)
    check_pair(question_folder,token,label)
    print(f'{label}: folder, tracker, question JSON and PNG readable; no writes.')

def main():
    cfg=validate_config(os.environ['RHX_IMPORT_DRIVE_CONFIG'])
    cloud=os.environ['RHX_CLOUD_TOKEN'];drive=os.environ['RHX_DRIVE_TOKEN']
    result=api(FIRESTORE+'syllabuses?pageSize=1&mask.fieldPaths=year',cloud,'Firestore syllabus read')
    require('documents' in result,'No syllabus metadata found.')
    print('Keyless ReadyHeroX syllabus read verified.')
    for subject,config in cfg.items(): check_subject(subject,config,drive)
    print('Read-only connection checks passed. No question imports, app deployment, tracker writes or other modifications.')

if __name__=='__main__':
    try: main()
    except Failure as e: sys.exit(str(e))
    except (KeyError,TypeError,ValueError,StopIteration): sys.exit('Import access check rejected invalid configuration or data format.')
