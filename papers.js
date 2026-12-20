async function papers(){
const raw='https://raw.githubusercontent.com/Guosz123/t6ss.com/main/papers.json'
async function request(url){let r=await fetch(url,{signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error(r.status);return r.json()}
async function query(){
const base='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
let found=new Map()
for(let [name,full] of [['沈锡辉','Shen Xihui'],['郭胜志','Guo Shengzhi']]){
let term='"'+full+'"[FAU] AND ("Northwest A&F University"[AD] OR "Northwest Agriculture and Forestry University"[AD])'
let ids=(await request(base+'esearch.fcgi?db=pubmed&retmode=json&retmax=35&sort=pub+date&term='+encodeURIComponent(term))).esearchresult.idlist
console.log(name,ids.length)
if(!ids.length)throw Error('No matches '+name)
for(let id of ids)found.set(id,[...(found.get(id)||[]),name])
await new Promise(resolve=>setTimeout(resolve,500))
}
let result=(await request(base+'esummary.fcgi?db=pubmed&retmode=json&id='+[...found.keys()].join(','))).result
return result.uids.map(id=>{let p=result[id];return {id,names:found.get(id),title:p.title,journal:p.fulljournalname,date:(p.sortpubdate||'').split(' ')[0].replaceAll('/','-')}}).sort((a,b)=>b.date.localeCompare(a.date))
}
if(typeof document==='undefined')return query()
const label=()=>{statusText.textContent=statusText.textContent.replace('Europe PMC','PubMed')}
label();setTimeout(label,0)
try{return await Promise.any([query(),request(raw)])}finally{setTimeout(label,50)}
}
