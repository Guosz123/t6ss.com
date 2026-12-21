/* Invoked by GitHub Actions. The website uses only the resulting static metadata. */
const fs = require('node:fs')
const members = ['Xihui Shen','Yao Wang','Huawei Gu','Shengzhi Guo','Changfu Li','Qinmeng Liu','Junfeng Pan','Shuyu Li','Wenshuai Li','Lei Xu','','Yantao Yang','Lei Zhang','Lingfang Zhu','Xiaoxiao Zhang']
const norm=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/[^a-z]/g,'')
const variants=new Map(members.flatMap((name,i)=>!name?[]:[name,name.split(' ').reverse().join(' ')].map(n=>[norm(n),i])))
const member=name=>variants.get(norm(name))
const faculty=new Set([0,1,2,4,6,7,8,9,11,12,13])
const distinct=values=>[...new Set(values.filter(i=>Number.isInteger(i)))]
const crMember=a=>member(a.given+' '+a.family)
const college=aff=>{
 const s=norm(aff)
 return (/collegeoflifesciences?/.test(s)&&/northwest(af|aandf|agricultur(e|al)(and)?forestry)university/.test(s))||/西北农林科技大学.{0,6}生命科学学院/.test(aff)
}
const doiKey=s=>String(s||'').replace(/^https?:\/\/(dx\.)?doi.org\//i,'').toLowerCase().trim()
const okDoi=s=>/^10\.\d{4,9}\/[^\s<>]+$/i.test(s)
const clean=s=>String(s||'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&[ln]bsp;/g,' ').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim()
const iso=ms=>new Date(ms).toISOString().slice(0,10)
const now=Date.now(), today=iso(now+8*3600000)
function online(item){
 const parts=item?.['published-online']?.['date-parts']?.[0]
 if(!parts||parts.length!==3)return null
 const date=parts.map(n=>String(n).padStart(2,'0')).join('-')
 return /^\d{4}-\d\d-\d\d$/.test(date)&&date<=today?date:null
}
function affiliation(a){return [...(a.raw_affiliation_strings||[]),...(a.affiliations||[]).map(e=>e.raw_affiliation_string)].some(college)}
function byline(work){
 const authors=work?.authorships||[]
 const local=authors.filter(affiliation)
 const team=local.map(a=>member(a.raw_author_name)??member(a.author?.display_name)).filter(i=>i!=null)
 return {authors,ids:distinct(team),team:team.length>0,shen:team.includes(0),corr:local.some(a=>a.is_corresponding===true)}
}
// Keep affiliation filtering independent from the author roles shown in the UI.
// Co-first credits require explicit attribution, never infer them from second place.
const displayNames=['沈锡辉','王瑶','谷华玮','郭胜志','李长富','刘钦萌','潘君风','李书宇','李文帅','徐磊',null,'杨彦涛','张磊','朱玲芳','张笑笑']
function credit(p,authors=[],cr={}){
 const getId=a=>member(a.raw_author_name)??member(a.author?.display_name)
 const verified=id=>p.team.includes(id)?displayNames[id]:null
 const first=authors.length?getId(authors[0]):cr?.author?.length?crMember(cr.author[0]):null
 p.first=[verified(first)].filter(Boolean)
 p.corr=[...new Set(authors.filter(a=>a.is_corresponding===true).map(getId).map(verified).filter(Boolean))]
 return p
}

const wait=t=>new Promise(r=>setTimeout(r,t))
let failures=0,scans=0
async function get(url,html=false){
 const host=new URL(url).hostname
 for(let n=0;n<2;n++){
  try{
   await wait(n===0?490:2500)
   const r=await fetch(url,{headers:{'User-Agent':'T6SS-Publications/2.0 (https://t6ss.com/)','Accept':html?'text/html':'application/json'},signal:AbortSignal.timeout(16000)})
   if(r.status===404)return null
   if(!r.ok){if(n===0&&r.status>=500)continue;throw Error('HTTP '+r.status)}
   return html?await r.text():await r.json()
  }catch(e){
   if(n===0&&!e.message.startsWith('HTTP '))continue
   failures++
   if(failures<12)console.warn(host,e.message)
   return null
  }
 }
}
const cross='https://api.crossref.org/works'
const alex='https://api.openalex.org/works'
const query=(url,params)=>get(url+'?'+new URLSearchParams(params))
const fields='doi,authorships,publication_date,primary_location,title'
const record=(id,work,shen,date)=>({doi:id,title:clean(work.title?.[0]),journal:clean(work['container-title']?.[0]),shen,date})
// Check author-specific affiliations and correspondence on public publisher pages.
// Accept a positive match only when the byline ties one of the names to the college.
async function publisher(id){
 const prefix=id.split('/')[0]
 const base=({'10.1186':'https://link.springer.com/article/','10.1007':'https://link.springer.com/article/','10.1038':'https://www.nature.com/articles/','10.1128':'https://journals.asm.org/doi/','10.1111':'https://onlinelibrary.wiley.com/doi/','10.1002':'https://onlinelibrary.wiley.com/doi/','10.1073':'https://www.pnas.org/doi/'})[prefix]
 if(!base)return null
 const page=await get(base+(prefix==='10.1038'?id.slice(8):id),true)
 if(!page)return null
 let current,authors=[],date,matchDOI=false
 for(const [tag] of page.matchAll(/<meta\b[^>]+>/gi)){
  const key=tag.match(/\bname=["']([^"']+)["']/i)?.[1].toLowerCase()
  const val=clean(tag.match(/\bcontent="([^"]*)"/i)?.[1]||tag.match(/\bcontent='([^']*)'/i)?.[1])
  if(key==='citation_author'){current={name:val};authors.push(current)}
  if(key==='citation_author_institution'&&current&&college(val))current.here=true
  if(key==='citation_doi'&&doiKey(val)===id)matchDOI=true
  if(key==='citation_online_date'||key==='citation_online_publication_date')date=val.replaceAll('/','-')
 }
 if(!matchDOI)return null
 const local=authors.filter(a=>a.here)
 const block=clean(page.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<[^>]+>/g,' ')).match(/correspondence (?:to|should be addressed to)\s+(.{1,460}?)(?:\.(?:\s|$)|Ethics declarations|Author contributions)/i)?.[1]
 const team=local.map(a=>member(a.name)).filter(i=>i!=null)
 if(!team.length||!block||!local.some(a=>norm(a.name).length>=5&&norm(block).includes(norm(a.name))))return null
 return {ids:distinct(team),shen:team.includes(0),date:date&&/^\d{4}-\d\d-\d\d$/.test(date)&&date<=today?date:null}
}
// A title fingerprint is a corroborating signal, not an author ID. Public profile
// https://www.researchgate.net/profile/Xihui-Shen and /2, journal entries only.
const fingerprints=new Set('nnpili lwavtk bbujdp 190g95m wddf2o 1jqcxuf glgnvy cbvn4b 1d1ewic 1wowwkq 5bp5a9 1ab5pq0 1n8e9wl 1bnuegj 1jn55l9 19qrjee 1srakcs 1uwklog biamw9 1tb8a9h 1fye1tc 1737lc4 1ng0lde 11i9kla wg5dqv v2s9uy 181ag8b bf5us9 ykvcn2 137sjct 1htreky q0di9x lc18rt bgmsmt lau9bd ktt5wb 1o8rlkt nv99ez 1qcql2z 1er5v30 fb7i6c 1nx6h12 r08mgk 1uc9xf4 1jv3sxa 19ae2yy ob0ovv 639xln 8putqb gq08dt 5vpdne 167ww7j 1p6uhgx 1624h5g uutwjj dsqcj5 r6b1jj 1wnfnxm 11mdt9f ob5fyk 1oacslv zpcuen ycxvlv eglm5d 19ofpu9 rz2l2t 84frji ijqshj 1oul0q5 7nvx2t 1oqqzr7 3i6mew 26gz74 1hrn3yc 19p032a 1wb2va8 1xdrdeq 1qq4ezq 1etjbhm cqsdvk sozgok 18i9mki lecaai 12vp415 1ciqqsv 1vjsepa 1912oys 1dmc5ks ltjee7 1j47ql4 1r93sn8 krgvqn 1ntbu24 jdwdpp og87zq 1d3xkz7 n9dkfa 1bvu0h9 zlwh82 n1czbh 1e34at1 p83nwm oy9bd m5yocc fzywjb 14l4zea 1gw2fjd 18anwnj 1j43zz5 r7thx3 lpbxka 9xdj0l gtijjq 1541v3i 1mifxcy yby06n 1oqe35z 61x1g9 wbmhbo 1i28z7s 1uq1sj 1fb7gb1 qob9vp 1i2q3vp 4rel0x ix06ee 1kohznn e4q5mz u1n2av 13ja3fl 1nzs5i4 1bo73lq 1jjh3nm jiomy8 qkz2qf 3c5ebh 109mml9 137cu66 1izcb3q 1nglnas 1wkt9wf 1g7sc1x 364o1j b3omq9 1viloo9 q1cxuj 145c9gk 18m7x1'.split(' '))
function listed(title){
 let h=1779033703
 for(const c of clean(title).toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,52))h=Math.imul(h^c.charCodeAt(0),3432918353)
 return fingerprints.has((h>>>0).toString(36))
}
// Manually reviewed namesakes, duplicate identifier and meeting abstract.
const withheld=new Set(["10.21037/tcr-23-1940","10.4238/2015.april.13.2","10.1074/jbc.m110.172007","10.3724/sp.j.1206.2011.00513","10.1360/062004-32","10.4049/jimmunol.184.supp.89.29"])
const orcid='0000-0001-6867-8887'
const shenName=s=>member(s)===0||s==='沈锡辉'
const nw=s=>/northwest(aandf|af|agricultur(e|al)(and)?forestry)university/.test(norm(s))||/西北农林科技大学/.test(s)
const exclude=t=>/^(?:publisher.s |author |editorial )?(?:correction\b|erratum\b|corrigendum\b|retraction\b|supplementary |supplemental |supporting information|addendum\b|peer review\b|withdrawn\b|retracted\b)|remote sensing-based integrated approach/i.test(clean(t))
const affiliationText=a=>[...(a.raw_affiliation_strings||[]),...(a.affiliations||[]).map(x=>x.raw_affiliation_string)].filter(Boolean)
function personalOA(w){
 const a=(w.authorships||[]).find(x=>shenName(x.author?.display_name)||shenName(x.raw_author_name)||x.author?.orcid?.endsWith(orcid))
 if(!a||(!shenName(a.raw_author_name)&&!shenName(a.author?.display_name))||w.is_retracted||!['article','review'].includes(w.type)||w.primary_location?.source?.type!=='journal'||exclude(w.title))return false
 return affiliationText(a).some(nw)||listed(w.title)||a.institutions?.some(i=>i.id?.endsWith('/I89652312'))||a.author?.orcid?.endsWith(orcid)&&!affiliationText(a).length
}
const crossName=a=>shenName((a.given||'')+' '+(a.family||''))
function personalCR(w){
 const a=w.author?.find(x=>crossName(x)||x.ORCID?.endsWith(orcid))
 if(!a||!crossName(a)||exclude(w.title?.[0]))return false
 return a.ORCID?.endsWith(orcid)||a.affiliation?.some(f=>nw(f.name))||listed(w.title?.[0])
}
function historicalDate(w){
 const ymd=w.published?.['date-parts']?.[0]
 if(!ymd||ymd[0]>=Number(today.slice(0,4)))return null
 return ymd.map(n=>String(n).padStart(2,'0')).join('-')
}
async function history(rows){
 const older=rows.size<100||new Date().getUTCDay()===0&&new Date().getUTCHours()<4
 const oa=new Map(),cr=new Map()
 const initial=rows.size
 const getOA=async(filter)=>{
  const resp=await query(alex,{filter,per_page:100,select:fields+',type,is_retracted'})
  if(!resp?.results)return
  for(const w of resp.results){
   const id=doiKey(w.doi)
   if(okDoi(id)&&!withheld.has(id)&&personalOA(w))oa.set(id,w)
  }
  console.log('ORCID group',filter,resp.meta?.count)
 }
 const base='authorships.author.orcid:'+orcid
 const year=Number(today.slice(0,4))
 const dateRanges=older?[[1990,2016],[2017,2020],[2021,2023],[2024,year]]:[[year-1,year]]
 for(const [lo,hi] of dateRanges)await getOA(base+',publication_year:'+lo+'-'+hi)
 // Obtain the resolved author ID from a known paper if ORCID filtering was incomplete.
 if(oa.size<(older?90:3)){
  const seed=await get(alex+'/https://doi.org/10.1038/s41467-023-43442-5')
  const author=seed?.authorships?.find(a=>shenName(a.author?.display_name)||shenName(a.raw_author_name))?.author?.id?.split('/').pop()
  if(/^A\d+$/.test(author))for(const [lo,hi] of dateRanges)await getOA('author.id:'+author+',publication_year:'+lo+'-'+hi)
 }
 for(const [lo,hi] of dateRanges){
  const from=older?lo+'-01-01':iso(now-125*86400000)
  const filter='type:journal-article,from-pub-date:'+from+',until-pub-date:'+(hi===year?(year+1)+'-12-31':hi+'-12-31')
  const resp=await query(cross,{filter,'query.author':'Xihui Shen',rows:250,select:'DOI,title,container-title,author,published-online,published'})
  if(!resp?.message?.items)continue
  for(const w of resp.message.items){
   const id=doiKey(w.DOI)
   if(okDoi(id)&&!withheld.has(id)&&(oa.has(id)||personalCR(w)))cr.set(id,w)
  }
 }
 let resolved=0
 for(const id of new Set([...oa.keys(),...cr.keys()])){
  const w=oa.get(id), strict=w&&byline(w).corr&&byline(w).shen
  const p=rows.get(id)
  if(p){
   p.shen=true;p.team=distinct([0,...(p.team||[])])
   if(strict)delete p.personal
   if(online(cr.get(id))&&(!p.date||online(cr.get(id))<p.date||p.date.length<10))p.date=online(cr.get(id))
   continue
  }
  let cw=cr.get(id)
  if(!cw&&resolved<180){
   cw=(await get(cross+'/'+encodeURIComponent(id)))?.message
   resolved++
  }
  if(cw?.type&&cw.type!=='journal-article')continue
  if(cw?.['published-online']?.['date-parts']?.[0]?.length===3&&!online(cw))continue
  const date=online(cw)||historicalDate(cw||{})||(w?.publication_date<year+'-01-01'?w.publication_date:null)
  const title=clean(cw?.title?.[0]||w?.title), journal=clean(cw?.['container-title']?.[0]||w?.primary_location?.source?.display_name)
  if(!title||!journal||exclude(title)||!date||!/^\d{4}(-\d\d){0,2}$/.test(date)||date>today)continue
  rows.set(id,{doi:id,title,journal,date,team:distinct([0,...(w?byline(w).ids:[]),...(cw?.author||[]).filter(a=>a.affiliation?.some(f=>college(f.name))).map(crMember)]),shen:true,checked:true,...(strict?{}:{personal:true})})
 }
 for(const [id,p] of rows)if(!p.first)credit(p,oa.get(id)?.authorships,cr.get(id))
 console.log('Historical bylines', {oa:oa.size,cr:cr.size,added:rows.size-initial,profileMatches:[...rows.values()].filter(x=>listed(x.title)).length})
}

async function papers(){
 const curated=JSON.parse(fs.readFileSync('index.html','utf8').split('<script id="archive" type="application/json">')[1].split('</script>')[0])
 const previous=JSON.parse(fs.readFileSync('papers.json','utf8').replace(/^\uFEFF/,''))
 const archive=[...previous.filter(p=>p.team?.some(i=>members[i])),...curated].filter(p=>!withheld.has(doiKey(p.doi)))
 const rows=new Map(archive.filter(p=>okDoi(p.doi)).map(p=>[doiKey(p.doi),p]))
 if(!rows.size)throw Error('Missing DOI archive')
 const candidates=new Map(),evidence=new Map()
 const start=iso(now-93*86400000)
 // Recent issues as well as online-first articles. Do not treat issue dates as online dates.
 const scan=await query(alex,{filter:'institutions.id:I89652312,from_publication_date:'+start+',type:article',sort:'publication_date:desc','per_page':100,select:fields})
 let oaUp=Array.isArray(scan?.results)
 function addOA(batch){
  for(const w of batch){
   const key=doiKey(w.doi)
   if(!okDoi(key)||rows.has(key))continue
   const b=byline(w)
   if(!b.team)continue
   evidence.set(key,b)
   if((b.corr||b.ids.some(i=>faculty.has(i)))&&!candidates.has(key))candidates.set(key,null)
  }
 }
 if(oaUp){
   scans++
   addOA(scan.results)
   const pages=Math.min(12,Math.ceil(scan.meta.count/100))
   for(let page=2;page<=pages;page++){
    const more=await query(alex,{filter:'institutions.id:I89652312,from_publication_date:'+start+',type:article',sort:'publication_date:desc',page,per_page:100,select:fields})
    if(!more?.results)break
    addOA(more.results)
   }
 }
 console.log('OpenAlex byline matches',evidence.size)
 // Crossref can include an online article even before an issue or subject index exists.
 let hits=0
 for(const name of members.filter(Boolean)){
  const result=await query(cross,{'query.author':name,'query.affiliation':'College of Life Sciences Northwest A&F University',filter:'type:journal-article,from-online-pub-date:'+start+',until-online-pub-date:'+today,rows:75,select:'DOI,title,container-title,published-online,author'})
  if(!result?.message?.items){if(hits===0&&failures>=4)break;continue}
  scans++;hits++
  for(const item of result.message.items){
   const id=doiKey(item.DOI)
   if(!okDoi(id)||!online(item)||rows.has(id))continue
   const authors=item.author||[]
   const matches=authors.filter(a=>member(a.given+' '+a.family)!=null)
   if(!matches.length)continue
   if(evidence.has(id)||matches.some(a=>member(a.given+' '+a.family)===0||a.affiliation?.some(f=>college(f.name)))||matches.length>=2)candidates.set(id,item)
  }
 }
 console.log('Crossref searches',hits,'combined candidates',candidates.size)
 const pending=[...candidates.keys()].filter(id=>!evidence.has(id)&&!id.includes('|')&&!id.includes(','))
 for(let i=0;i<pending.length;i+=25){
  const batch=await query(alex,{filter:'doi:'+pending.slice(i,i+25).join('|'),per_page:50,select:fields})
  if(batch?.results)addOA(batch.results)
 }
 let added=0
 for(const [id,item] of candidates){
  const info=evidence.get(id)
  const crIds=distinct((item?.author||[]).filter(a=>a.affiliation?.some(f=>college(f.name))).map(crMember))
  const ids=distinct([...(info?.ids||[]),...crIds])
  const pub=info?.corr||ids.some(i=>faculty.has(i))?null:await publisher(id)
  if(!pub&&!info?.corr&&!ids.some(i=>faculty.has(i)))continue
  const w=item||(await get(cross+'/'+encodeURIComponent(id)))?.message
  if(!w||doiKey(w.DOI)!==id||w.type&&w.type!=='journal-article')continue
  const date=online(w)||pub?.date
  if(!date)continue
  const p=record(id,w,info?.shen||pub?.shen||false,date)
  if(!p.title||!p.journal)continue
  if(exclude(p.title))continue
  p.team=distinct([...ids,...(pub?.ids||[]),...(rows.get(id)?.team||[])])
  p.shen=p.team.includes(0);p.checked=true
  credit(p,info?.authors,w);rows.set(id,p);added++
 }
 // Once per archived record replace historical issue dates with publisher online dates where available.
 if(hits)for(const [id,p] of rows){
   if(p.checked||!archive.some(a=>doiKey(a.doi)===id))continue
   const w=(await get(cross+'/'+encodeURIComponent(id)))?.message
   if(!w||doiKey(w.DOI)!==id)continue
   if(online(w))p.date=online(w)
   p.checked=true
 }
 await history(rows)
 for(const [id,p] of rows){p.team=(p.team||[]).filter(i=>members[i]);if(!p.team.length)rows.delete(id);else if(!p.first)credit(p)}
 console.log({scans,failures,added,total:rows.size})
 if(!scans)throw Error('Metadata sources unavailable, preserving previous snapshot')
 for(const id of withheld)rows.delete(id)
 for(const p of rows.values())p.title=p.title.replace(/&lt;\/?i&gt;/g,'').replace('inCorynebacterium','in Corynebacterium')
 return [...rows.values()].sort((a,b)=>b.date.localeCompare(a.date))
}
if(typeof module!=='undefined')module.exports={papers,byline,online,member,college,credit}
