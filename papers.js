/* Invoked by GitHub Actions. The website uses only the resulting static metadata. */
const fs = require('node:fs')
const members = ['Xihui Shen','Yao Wang','Huawei Gu','Shengzhi Guo','Changfu Li','Qinmeng Liu','Junfeng Pan','Shuyu Li','Wenshuai Li','Lei Xu','Leilei Yang','Yantao Yang','Lei Zhang','Lingfang Zhu','Xiaoxiao Zhang']
const norm=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/[^a-z]/g,'')
const variants=new Map(members.flatMap((name,i)=>[name,name.split(' ').reverse().join(' ')].map(n=>[norm(n),i])))
const member=name=>variants.get(norm(name))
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
 return {team:team.length>0,shen:team.includes(0),corr:local.some(a=>a.is_corresponding===true)}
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
 return {shen:team.includes(0),date:date&&/^\d{4}-\d\d-\d\d$/.test(date)&&date<=today?date:null}
}
async function papers(){
 const curated=JSON.parse(fs.readFileSync('index.html','utf8').split('<script id="archive" type="application/json">')[1].split('</script>')[0])
 const previous=JSON.parse(fs.readFileSync('papers.json','utf8').replace(/^\uFEFF/,''))
 const archive=[...curated,...previous]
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
   if(b.corr&&!candidates.has(key))candidates.set(key,null)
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
 for(const name of members){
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
  const pub=info?.corr?null:await publisher(id)
  if(!pub&&!info?.corr)continue
  const w=item||(await get(cross+'/'+encodeURIComponent(id)))?.message
  if(!w||doiKey(w.DOI)!==id||w.type&&w.type!=='journal-article')continue
  const date=online(w)||pub?.date
  if(!date)continue
  const p=record(id,w,info?.shen||pub?.shen||false,date)
  if(!p.title||!p.journal)continue
  rows.set(id,p);added++
 }
 // Once per archived record replace historical issue dates with publisher online dates where available.
 if(hits)for(const [id,p] of rows){
   if(p.checked||!archive.some(a=>doiKey(a.doi)===id))continue
   const w=(await get(cross+'/'+encodeURIComponent(id)))?.message
   if(!w||doiKey(w.DOI)!==id)continue
   if(online(w))p.date=online(w)
   p.checked=true
 }
 console.log({scans,failures,added,total:rows.size})
 if(!scans)throw Error('Metadata sources unavailable, preserving previous snapshot')
 return [...rows.values()].sort((a,b)=>b.date.localeCompare(a.date))
}
if(typeof module!=='undefined')module.exports={papers,byline,online,member,college}
