async function papers(){
if(typeof document!=='undefined'){
const r=await fetch('https://raw.githubusercontent.com/Guosz123/t6ss.com/main/papers.json',{cache:'no-store'})
if(!r.ok)throw Error(r.status)
return (await r.json()).filter(p=>p.verified)
}
const run=require('node:child_process').execFileSync
return JSON.parse(run('python3',['-c',String.raw`
import urllib.request as u,urllib.parse as q,time,json,xml.etree.ElementTree as E,re,sys
names='XihuiShen YaoWang HuaweiGu ShengzhiGuo ChangfuLi QinmengLiu JunfengPan ShuyuLi WenshuaiLi LeiXu LeileiYang YantaoYang LeiZhang LingfangZhu XiaoxiaoZhang'.lower().split()
def get(api,**params):
 for k in range(4):
  time.sleep(.45+k)
  try:return u.urlopen('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'+api+'.fcgi?'+q.urlencode(params),timeout=45).read()
  except Exception:
   if k==3:raise
ids=json.loads(get('esearch',db='pubmed',retmode='json',term='("Northwest A&F University"[AD] OR "Northwest Agriculture and Forestry University"[AD]) AND ("College of Life Sciences"[AD] OR "College of Life Science"[AD]) AND ('+' OR '.join('"'+n+'"[FAU]' for n in ['Shen Xihui','Wang Yao','Gu Huawei','Guo Shengzhi','Li Changfu','Liu Qinmeng','Pan Junfeng','Li Shuyu','Li Wenshuai','Xu Lei','Yang Leilei','Yang Yantao','Zhang Lei','Zhu Lingfang','Zhang Xiaoxiao'])+')',retmax=9999))['esearchresult']['idlist']
out={}
def norm(s):return re.sub('[^a-z]','',s.lower())
for i in range(0,len(ids),100):
 for p in E.fromstring(get('efetch',db='pubmed',id=','.join(ids[i:i+100]),retmode='xml')).findall('PubmedArticle'):
  a=p.find('MedlineCitation/Article')
  pm=p.findtext('MedlineCitation/PMID')
  team=set()
  corr=pm=='40600060'
  for author in a.findall('AuthorList/Author'):
   n=norm((author.findtext('ForeName') or '')+(author.findtext('LastName') or ''))
   for f in author.findall('AffiliationInfo/Affiliation'):
    s=f.text or ''
    if 'collegeoflifescience' in norm(s) and re.search('northwest(af|aandf|agricultureandforestry)university',norm(s)):
     if n in names:team.add(n)
     if re.search(r'electronic address:|corresponding author|correspondence:',s,re.I) and '@' in s:corr=True
  if not team or not corr:continue
  d=a.find('ArticleDate')
  if d is None:d=a.find('Journal/JournalIssue/PubDate')
  date='-'.join(d.findtext(k) for k in ['Year','Month','Day'] if d.findtext(k))
  out[pm]=dict(id=pm,title=''.join(a.find('ArticleTitle').itertext()),journal=a.findtext('Journal/Title'),date=date,shen=names[0] in team,verified=True)
if not out:raise ValueError('No matches')
print(json.dumps(sorted(out.values(),key=lambda p:p['date'],reverse=True)))
`],{encoding:'utf8'}))
}
