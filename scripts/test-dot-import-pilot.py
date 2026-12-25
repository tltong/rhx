#!/usr/bin/env python3
import importlib.util, unittest, os, json, io
from unittest.mock import patch
from PIL import Image
s=importlib.util.spec_from_file_location('pilot',os.path.join(os.path.dirname(__file__),'dot-import-pilot.py'));p=importlib.util.module_from_spec(s);s.loader.exec_module(p)

class TestPilot(unittest.TestCase):
    def setUp(self):
        b=io.BytesIO();Image.new('RGB',(10,10),'red').save(b,'PNG');self.b=b.getvalue()
        self.item={'meta':{'subject':'Mathematics','id':'Q930','language':'Chinese','difficulty':'Easy','png_sha':p.sha(self.b)},'png':self.b,'q':{'questionText':'Which equals 0?','options':{'a':'0','b':'1','c':'2','d':'3'},'correctAnswer':'a','group':'assessment','hasDiagram':True,'explanation':'Zero','difficulty':'easy','specialInstruction':'','sourceId':'drive:private:Q930','language':'Chinese','syllabusId':'s','topicId':'t'},'description':'Two cards','id':'drive-example','route':'questions/s/topics/t/languages/chinese/diagramGroups/withDiagram/questionItems','other_route':'questions/s/topics/t/languages/chinese/diagramGroups/withoutDiagram/questionItems','status':''}
        self.item['path']=self.item['route']+'/'+self.item['id'];self.item['storagePath']='mcq-question-images/'+p.sha(self.b)+'.png'
        self.token='1234abcd-1234-1234-1234-1234abcd1234';self.image={'storagePath':self.item['storagePath'],'description':self.item['description'],'url':'https://firebasestorage.googleapis.com/v0/b/'+p.BUCKET+'/o/mcq-question-images%2F'+p.sha(self.b)+'.png?alt=media&token='+self.token}
        self.record={**self.item['q'],'image':self.image,'firstUsedAt':None};self.doc={'name':'projects/readyherox/databases/(default)/documents/'+self.item['path'],'fields':{k:p.fs_scalar(v) for k,v in self.record.items()}}
    def test_png_validation(self):
        p.verify_png(self.b)
        with self.assertRaises(Exception):p.verify_png(self.b[:12])
    def test_exact_triplet(self):
        self.assertEqual(p.parse_rows('Q1'+'23,Q124,Q125'),['Q123','Q124','Q125'])
        for bad in ('Q001,Q001,Q002','Q001','Q001,Q002,Q003,Q004','../../a,Q002,Q003'):
            with self.assertRaises(p.Failure):p.parse_rows(bad)
    def test_existing_record_conflict(self):
        self.assertTrue(p.matches_record(self.record,self.item))
        self.assertFalse(p.matches_record({**self.record,'correctAnswer':'b'},self.item))
        self.assertTrue(p.matches_record({**self.record,'firstUsedAt':'later'},self.item))
    def test_cap(self):
        filled=[{'fields':{'difficulty':{'stringValue':'easy'},'sourceId':{'stringValue':str(i)}}} for i in range(30)]
        with patch.object(p,'list_docs',side_effect=[filled,[]]),patch.object(p,'doc_get',return_value=None):
            with self.assertRaises(p.Failure):p.preflight(self.item,'token')
    def test_existing_import_idempotency(self):
        with patch.object(p,'list_docs',side_effect=[[self.doc],[]]),patch.object(p,'doc_get',return_value=self.doc):self.assertTrue(p.preflight(self.item,'token'))
        with patch.object(p,'preflight',return_value=True),patch.object(p,'verify_image',return_value=self.image),patch.object(p,'api') as write,patch.object(p,'doc_get',return_value=self.doc),patch.object(p,'verify_public_image'):
            self.assertFalse(p.import_one(self.item,'token'));write.assert_not_called()
    def test_create_only(self):
        with patch.object(p,'preflight',return_value=False),patch.object(p,'verify_image',return_value=self.image),patch.object(p,'api',return_value=(200,{})) as write,patch.object(p,'doc_get',return_value=self.doc),patch.object(p,'verify_public_image'):
            self.assertTrue(p.import_one(self.item,'token'));(url,*_),kw=write.call_args;self.assertIn('documentId=drive-example',url);self.assertEqual(kw['method'],'POST');self.assertEqual(json.loads(kw['body'])['fields']['firstUsedAt'],{'nullValue':None})
    def test_conditional_image_create(self):
        meta={'name':self.item['storagePath'],'contentType':'image/png','size':str(len(self.b)),'metadata':{'firebaseStorageDownloadTokens':self.token}}
        with patch.object(p,'api',side_effect=[(404,None),(200,{}),(200,meta)]) as req,patch.object(p,'request',return_value=(200,self.b)):
            self.assertEqual(p.verify_image(self.item,'token',True),self.image);(url,*_),kw=req.call_args_list[1];self.assertIn('ifGenerationMatch=0',url);self.assertEqual(kw['method'],'POST')
    def test_syllabus_language(self):
        self.assertTrue(p.language_matches('Bahasa Malaysia','Bahasa Melayu'));self.assertFalse(p.language_matches('Tamil','Chinese'))
        self.assertEqual(p.subject_name('科学 (Science)'),'科学');self.assertEqual(p.topic_name('01 科学技能'),'科学技能')

if __name__=='__main__':unittest.main()
