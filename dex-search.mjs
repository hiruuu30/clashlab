// Search the current engine catalog locally; no requests are needed while typing.
export const normalizeDexQuery = value => String(value ?? '').normalize('NFKD')
 .replace(/\p{M}/gu,'').toLowerCase().replace(/&/g,' and ')
 .replace(/[^a-z0-9]+/g,' ').trim().replace(/ +/g,' ');

const compact = s => s.replaceAll(' ','');
const dexNumber = s => s.replace(/^0+(?=\d)/,'');
const words = s => s.split(' ').filter(Boolean);
const fields = values => [...new Set(values.map(normalizeDexQuery).filter(Boolean))];

export function indexDex(catalog, entries){
 return new Map(entries.map(p=>{
  const names=fields([p.name,...(/\b(?:black|white)\b/i.test(p.name)&&/kyurem/i.test(p.name)?[p.name.split(/[\s-]+/).reverse().join(' ')]:[])]);
  const metadata=fields([p.ability,p.role,p.rarity,p.ranged?'ranged':'melee',
   ...(p.types||[]).map(t=>catalog.types[t]??t),
   ...[p.innate,...(p.learn||[])].filter(Boolean).map(t=>catalog.skills[t]??t)]);
  const ids=fields([p.speciesId,p.id]).map(compact);
  const numbers=ids.flatMap(id=>{const m=id.match(/^(\d+)(?:f\d+)?$/);return m?[dexNumber(m[1])]:[];});
  return [p.key,{names,ids,numbers,metadata,
   nameWords:[...new Set(names.flatMap(words))], metaWords:[...new Set(metadata.flatMap(words))]}];
 }));
}

export function compileDexQuery(value){
 const q=normalizeDexQuery(value).slice(0,100).trim(),tokens=[...new Set(words(q))];
 return {q,tokens,joined:compact(q),numeric:/^\d+$/.test(q)};
}

// One missing/extra/replaced letter, or one adjacent transposition.
function near(a,b){
 if(Math.abs(a.length-b.length)>1)return false;
 if(a.length===b.length){
  const i=[...a].findIndex((x,n)=>x!==b[n]);
  if(i<0)return true;
  return a.slice(i+1)===b.slice(i+1)||
   a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
 }
 if(a.length>b.length)[a,b]=[b,a];
 let i=0;while(i<a.length&&a[i]===b[i])i++;
 return a.slice(i)===b.slice(i+1);
}

export function scoreDex(entry,query){
 const {q,tokens,joined,numeric}=query;
 if(!q)return 0;
 if(!entry)return -1;
 if(numeric)return entry.numbers.includes(dexNumber(q))?1000:-1;
 if(entry.ids.includes(joined)&&/\d/.test(joined))return 1050;
 const {names,metadata,nameWords,metaWords}=entry;
 if(names.some(n=>n===q||compact(n)===joined))return 1000;
 if(names.some(n=>n.startsWith(q)||compact(n).startsWith(joined)))return 900;
 const nameHits=tokens.map(t=>nameWords.includes(t)?100:nameWords.some(w=>w.startsWith(t))?75:
  t.length>=3&&nameWords.some(w=>w.includes(t))?55:0);
 if(nameHits.every(Boolean))return 770+Math.round(nameHits.reduce((a,b)=>a+b,0)/tokens.length);
 if(metadata.includes(q))return 600;
 let score=0,typos=0;
 for(let i=0;i<tokens.length;i++){
  const t=tokens[i];let hit=nameHits[i];
  if(!hit&&/^\d+$/.test(t)&&entry.numbers.includes(dexNumber(t)))hit=75;
  if(!hit&&metaWords.includes(t))hit=55;
  if(!hit&&t.length>=2&&metaWords.some(w=>w.startsWith(t)))hit=40;
  if(!hit&&t.length>=3&&metaWords.some(w=>w.includes(t)))hit=30;
  if(!hit&&t.length>=4&&typos===0&&nameWords.some(w=>near(t,w))){hit=20;typos++;}
  if(!hit)return -1;
  score+=hit;
 }
 return (typos?300:450)+Math.round(score/tokens.length);
}
