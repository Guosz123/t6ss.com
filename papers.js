async function papers(){
let results=await Promise.all(['Shen Xihui','Guo Shengzhi'].map(async name=>{
let query='AUTH_FULL:"'+name+'" AND AFF:"Northwest" AND SRC:MED'
let r=await fetch('https://www.ebi.ac.uk/europepmc/webservices/rest/search?'+new URLSearchParams({query,format:'json',resultType:'core',pageSize:60,sort:'FIRST_PDATE_D desc'}),{signal:AbortSignal.timeout(20000)})
if(!r.ok)throw Error(r.status)
return (await r.json()).resultList.result.flatMap(p=>{
let names=(p.authorList?.author||[]).filter(a=>/^(shenxihui|guoshengzhi)$/i.test((a.lastName+a.firstName).replace(/[ -]/g,''))&&a.authorAffiliationDetailsList?.authorAffiliation?.some(f=>/northwest(a(and)?f|agricultur)/i.test(f.affiliation.replace(/[^a-z]/gi,'')))).map(a=>a.lastName.toLowerCase()=='shen'?'沈锡辉':'郭胜志')
return names.length?[{names,title:p.title,id:p.id,date:p.firstPublicationDate,journal:p.journalInfo?.journal?.title}]:[]
})
}))
let list=[...new Map(results.flat().map(p=>[p.id,p])).values()].sort((a,b)=>b.date.localeCompare(a.date))
if(!list.length)throw Error('empty')
return list
}
