import {compileDexQuery,indexDex,scoreDex} from './dex-search.mjs';

export const tiers = [
 ['S','#ff7f7f'],['A','#ffbf7f'],['B','#ffdf7f'],
 ['C','#ffff7f'],['D','#bfff7f']
];
const labels=tiers.map(([label])=>label);
const emptyBoard=()=>Object.fromEntries(labels.map(t=>[t,[]]));
const safe=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const legacyKey='clashlab-tier-board-v1';
const storageKey='clashlab-tier-categories-v2';
const baseVisibilityKey='clashlab-tier-show-base-v1';
const megaVisibilityKey='clashlab-tier-show-mega-v1';
const defaultCategory='all';
const megaCategory='mega';
const regions=[
 ['Kanto',1,151],['Johto',152,251],['Hoenn',252,386],['Sinnoh',387,493],
 ['Unova',494,649],['Kalos',650,721],['Alola',722,807],['Galar',810,898],
 ['Hisui',899,905],['Paldea',906,1025]
];
const rarityOrder=['Common','Uncommon','Rare','Epic','Legendary','Mythic'];
// Banked game forms like 0646f01 use their base species' National Dex region.
export function dexRegion(id){
 const match=String(id??'').match(/^(\d{1,4})(?:f\d+)?$/i);
 if(!match)return '';
 const n=Number(match[1]);
 return regions.find(([,start,end])=>n>=start&&n<=end)?.[0]||'';
}
export function buildTierRoster(species){
 const ordinary=[],mega=[],seen=new Set();
 for(const p of species){
  const id=String(p.id);
  if(!seen.has(id)){ordinary.push({...p,id,key:id});seen.add(id);}
  for(const form of p.megaForms??[]){
   if(!form?.id||!form?.name)continue;
   const key='mega:'+id+':'+String(form.form??form.id);
   if(seen.has(key))continue;
   seen.add(key);
   mega.push({...p,id:key,key,speciesId:id,imageId:String(form.id),name:form.name,
    types:form.types??p.types,portrait:form.portrait??null,isMegaForm:true});
  }
 }
 return [...ordinary,...mega];
}

export function categoriesFor(entries){
 const found=new Set(entries.map(p=>p.rarity).filter(r=>typeof r==='string'&&r.trim()));
 const rarity=[...rarityOrder.filter(r=>found.delete(r)),...[...found].sort()];
 const populated=new Set(entries.map(p=>dexRegion(p.speciesId??p.id)));
 return [
  {key:defaultCategory,name:'All Pokémon',group:'',matches:()=>true},
  ...(entries.some(p=>p.isMegaForm)?[{key:megaCategory,name:'Mega Evolutions',group:'',matches:p=>p.isMegaForm===true}]:[]),
  ...rarity.map(name=>({key:'rarity:'+name,name,group:'Rarity',matches:p=>p.rarity===name})),
  ...regions.filter(([name])=>populated.has(name)).map(([name])=>({
   key:'region:'+name,name,group:'Region of origin',matches:p=>dexRegion(p.speciesId??p.id)===name
  }))
 ];
}
export function isBaseEvolution(p){
 return !p?.isMegaForm&&!p?.previous&&Array.isArray(p?.evolutions)&&p.evolutions.some(e=>Boolean(e?.to));
}
export function rarityBorder(p){
 const color=p?.rarityColor;
 return typeof color==='string'&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)?color:'#777';
}
const record=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
function readStorage(key){
 try{return record(JSON.parse(localStorage.getItem(key)));}catch{return {};}
}

const pageSize=30;

export function cleanBoard(saved,valid){
 const next=emptyBoard(),seen=new Set();
 for(const t of labels){
  const tiles=Array.isArray(saved?.[t])?saved[t]:[];
  const values=t==='D'&&Array.isArray(saved?.F)?[...tiles,...saved.F]:tiles;
  for(const id of values)if(valid.has(id)&&!seen.has(id)){seen.add(id);next[t].push(id);}
 }
 return next;
}

export function moveTile(board,id,destination,before){
 if(destination!==''&&!labels.includes(destination)||id===before)return board;
 const next=Object.fromEntries(labels.map(t=>[t,board[t].filter(key=>key!==id)]));
 if(destination){
  const row=next[destination],i=row.indexOf(before);
  row.splice(i<0?row.length:i,0,id);
 }
 return next;
}

export function mountTierMaker({opener,getCatalog,portrait,requestPortraits}){
 const dialog=document.createElement('dialog');
 dialog.id='tier-maker';dialog.className='tier-maker';dialog.setAttribute('aria-labelledby','tier-title');
 dialog.innerHTML=`
 <header class="tier-head"><div><small>CLASHLAB / COMMUNITY TOOLS</small><h2 id="tier-title">Pokémon Tier Maker</h2></div>
 <button class="tier-button tier-close" type="button" data-close aria-label="Close Tier Maker" autofocus>×</button></header>
 <div class="tier-category-bar">
  <label class="tier-category"><span>Category</span><select data-category aria-label="Tier list category"></select></label>
  <p data-count></p>
 </div>
 <div class="tier-scroll">
  <p class="tier-instructions">Drag a Pokémon onto a row, or tap its tile and pick a tier.</p>
  <div class="tier-board" data-board aria-label="Pokémon tier board"></div>
  <section class="tier-library" aria-labelledby="tier-library-title" data-tier="">
   <div class="tier-library-head"><div><h3 id="tier-library-title">Unranked Pokémon</h3><p data-total></p></div><label class="tier-search">Search the roster<input type="search" data-search placeholder="Name or Dex number" maxlength="100" autocomplete="off"></label></div>
   <div class="tier-roster-filters">
    <label class="tier-base-toggle"><input type="checkbox" role="switch" data-show-base aria-describedby="tier-base-help" checked><span class="tier-switch" aria-hidden="true"></span><span>Show base evolutions</span></label>
    <label class="tier-base-toggle"><input type="checkbox" role="switch" data-show-mega aria-describedby="tier-mega-help" checked><span class="tier-switch" aria-hidden="true"></span><span>Show Mega Evolutions</span></label>
   </div>
   <span class="tier-sr" id="tier-base-help">Off hides first-stage Pokémon that can evolve from the unranked roster. Standalone Pokémon and existing rankings stay visible.</span>
   <span class="tier-sr" id="tier-mega-help">Off hides Mega Evolutions from the unranked roster. Existing rankings stay visible.</span>
   <div class="tier-pool" data-pool></div>
   <nav class="tier-pages" aria-label="Pokémon result pages"><button class="tier-button" type="button" data-prev>‹ Prev</button><span data-page></span><button class="tier-button" type="button" data-next>Next ›</button></nav>
  </section>
 </div>
 <div class="tier-dock"><div class="tier-selection" data-selection hidden></div>
  <div class="tier-actions"><button type="button" class="tier-button" data-undo disabled>Undo</button><button type="button" class="tier-button" data-reset>Reset</button><button type="button" class="tier-button tier-download" data-download>Download PNG</button></div>
 </div><span class="tier-sr" data-status role="status" aria-live="polite"></span>`;
 document.body.append(dialog);
 const $=s=>dialog.querySelector(s);
 const categorySelect=$('[data-category]'),baseToggle=$('[data-show-base]'),megaToggle=$('[data-show-mega]'),search=$('[data-search]'),pool=$('[data-pool]'),boardEl=$('[data-board]'),picker=$('[data-selection]'),scroll=$('.tier-scroll'),library=$('.tier-library');
 let mon=new Map(),categories=[],category=defaultCategory,index,board=emptyBoard(),page=0,selection='',dragging='',rowsById=new Map(),persisted=true,focusSource=null,exporting=false;
 let history=[],inMemory=new Map(),histories=new Map(),roster=[];
 try{baseToggle.checked=localStorage.getItem(baseVisibilityKey)!=='0';megaToggle.checked=localStorage.getItem(megaVisibilityKey)!=='0';}catch{}
 const categoryInfo=()=>categories.find(c=>c.key===category);
 const say=message=>{$('[data-status]').textContent=message;};
 const visibleInPool=p=>Boolean(p)&&(baseToggle.checked||!isBaseEvolution(p))&&(megaToggle.checked||!p.isMegaForm);
 const button=(id,rank)=>{
  const p=mon.get(id),name=p.name,imageId=p.imageId??id,src=portrait(imageId,p.portrait);
  return '<button class="tier-tile" type="button" draggable="true" data-mon="'+safe(id)+'" title="'+safe(p.rarity?name+' · '+p.rarity:name)+'" aria-label="'+safe(name+(rank?', Tier '+rank:''))+'" aria-pressed="'+(selection===id)+'"><img'+(src==='./mark.svg'?' data-portrait="'+safe(imageId)+'"':'')+' style="--tier-rarity:'+rarityBorder(p)+'" src="'+safe(src)+'" alt="" width="44" height="44" draggable="false"><span>'+safe(name)+'</span></button>';
 };
 function renderBoard(){
  rowsById=new Map(labels.flatMap(t=>board[t].map(id=>[id,t])));
  boardEl.innerHTML=tiers.map(([t,color])=>'<section class="tier-row" aria-label="Tier '+t+'" data-tier="'+t+'" style="--tier:'+color+'"><button class="tier-label" type="button" data-rank="'+t+'" aria-label="Place selected Pokémon in tier '+t+'" aria-disabled="'+!selection+'">'+t+'</button><div class="tier-row-tiles">'+board[t].map(id=>button(id,t)).join('')+'</div></section>').join('');
 }
 function renderPool(){
  const q=compileDexQuery(search.value);
  const results=[...mon.values()].filter(p=>!rowsById.has(p.id)&&visibleInPool(p)).map(p=>[p,scoreDex(index.get(p.id),q)]).filter(([,score])=>score>=0);
  if(q.q)results.sort((a,b)=>b[1]-a[1]);
  const pages=Math.max(1,Math.ceil(results.length/pageSize));
  page=Math.min(page,pages-1);
  pool.innerHTML=results.slice(page*pageSize,(page+1)*pageSize).map(([p])=>button(p.id,'')).join('')||
   '<p class="tier-empty">'+(category===megaCategory&&!megaToggle.checked?'Turn on Show Mega Evolutions to see unranked Megas.':q.q?'No unranked Pokémon match this search.':baseToggle.checked&&megaToggle.checked?'No unranked Pokémon left.':'No unranked Pokémon with these filters.')+'</p>';
  $('[data-total]').textContent=results.length+' '+(q.q?'matches': 'left to rank');
  $('[data-count]').textContent=rowsById.size+' / '+mon.size+' ranked';
  $('[data-page]').textContent=(page+1)+' / '+pages;
  $('[data-prev]').disabled=page===0;$('[data-next]').disabled=page+1>=pages;
  if(dialog.open)requestPortraits();
 }
 function renderSelection(){
  const current=rowsById.get(selection)||'';
  dialog.querySelectorAll('[data-mon]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.mon===selection)));
  dialog.querySelectorAll('[data-rank]').forEach(e=>e.setAttribute('aria-disabled',String(!selection)));
  picker.hidden=!selection;
  picker.innerHTML=selection?'<div class="tier-pick-head"><b>'+safe(mon.get(selection).name)+'</b><span>'+(current?'Tier '+current+' · Move to':'Pick a tier')+'</span><button class="tier-button" type="button" data-cancel aria-label="Cancel selection">×</button></div><div class="tier-choices">'+tiers.map(([t,color])=>'<button type="button" data-rank="'+t+'" style="--tier:'+color+'" aria-label="Move to tier '+t+'"'+(t===current?' disabled':'')+'>'+t+'</button>').join('')+(current?'<button class="tier-unrank tier-button" type="button" data-rank="">Unrank</button>':'')+'</div>':'';
  $('[data-undo]').disabled=!history.length;
  $('[data-reset]').disabled=!rowsById.size;
  $('[data-download]').disabled=exporting||!rowsById.size;
 }
 function render(){renderBoard();renderPool();renderSelection();}
 function save(){
  inMemory.set(category,board);
  try{
   const saved=readStorage(storageKey),boards=record(saved.boards);
   localStorage.setItem(storageKey,JSON.stringify({...saved,active:category,boards:{...boards,[category]:board}}));
   persisted=true;
  }catch{persisted=false;}
 }
 function setBoard(next){
  if(next===board||JSON.stringify(next)===JSON.stringify(board))return false;
  history.push(board);
  if(history.length>35)history.shift();
  board=next;save();return true;
 }
 function place(id,target,before,keyboard){
  if(!mon.has(id))return;
  const name=mon.get(id).name;
  if(!setBoard(moveTile(board,id,target,before)))return;
  selection='';render();
  say((target?name+' placed in tier '+target:name+' returned to unranked')+(persisted?'.':'. Browser storage unavailable.'));
  if(keyboard){
   const tile=[...dialog.querySelectorAll('[data-mon]')].find(e=>e.dataset.mon===id);
   (tile||search).focus({preventScroll:true});
  }
 }
 function select(id,viaKeyboard){
  selection=selection===id?'':id;renderSelection();
  if(selection){
   say(mon.get(selection).name+' selected. Choose a tier.');
   if(viaKeyboard)picker.querySelector('button[data-rank]:not(:disabled)')?.focus({preventScroll:true});
  }
 }
 function resetDrag(){
  dragging='';
  dialog.querySelectorAll('.tier-over').forEach(el=>el.classList.remove('tier-over'));
 }
 dialog.addEventListener('dragstart',e=>{
  const tile=e.target.closest('[data-mon]');if(!tile)return;
  dragging=tile.dataset.mon;
  e.dataTransfer.setData('text/plain',dragging);e.dataTransfer.effectAllowed='move';
 });
 dialog.addEventListener('dragover',e=>{
  const row=e.target.closest('[data-tier]');if(!dragging||!row)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  dialog.querySelectorAll('.tier-over').forEach(el=>{if(el!==row)el.classList.remove('tier-over');});
  row.classList.add('tier-over');
 });
 dialog.addEventListener('drop',e=>{
  const row=e.target.closest('[data-tier]');if(!dragging||!row)return;
  e.preventDefault();place(dragging,row.dataset.tier,row.dataset.tier?e.target.closest('[data-mon]')?.dataset.mon:undefined,false);resetDrag();
 });
 dialog.addEventListener('dragend',resetDrag);
 dialog.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  const data=b.dataset;
  if('close' in data){dialog.close();return;}
  if('mon' in data){select(data.mon,e.detail===0);return;}
  if('rank' in data){if(selection&&b.getAttribute('aria-disabled')!=='true')place(selection,data.rank,undefined,e.detail===0);return;}
  if('cancel' in data){
   const id=selection;selection='';renderSelection();
   [...dialog.querySelectorAll('[data-mon]')].find(el=>el.dataset.mon===id)?.focus({preventScroll:true});return;
  }
  if('prev' in data||'next' in data){
   page+='next' in data?1:-1;renderPool();
   if(b.disabled)(e.detail===0?pool.querySelector('button'):undefined)?.focus({preventScroll:true});
   if(pool.getBoundingClientRect().top<scroll.getBoundingClientRect().top)library.scrollIntoView({block:'start'});
   return;
  }
  if('undo' in data&&history.length){
   selection='';board=history.pop();save();render();say('Last change undone.');return;
  }
  if('reset' in data&&rowsById.size&&window.confirm('Return every Pokémon to Unranked? You can undo this.')){
   selection='';setBoard(emptyBoard());render();say('Tier list reset.');return;
  }
  if('download' in data&&!exporting){
   exporting=true;renderSelection();
   try{await downloadBoard(board,mon,portrait,categoryInfo()?.name||'All Pokémon');say('Tier list PNG ready.');}
   catch{say('Could not export the image. Try again.');window.alert('Could not export the tier list. Please try again.');}
   finally{exporting=false;renderSelection();}
  }
 });
 search.addEventListener('input',()=>{page=0;renderPool();});
 for(const [toggle,key,label] of [[baseToggle,baseVisibilityKey,'Base evolutions'],[megaToggle,megaVisibilityKey,'Mega Evolutions']]){
  toggle.addEventListener('change',()=>{
   if(selection&&!rowsById.has(selection)&&!visibleInPool(mon.get(selection)))selection='';
   try{localStorage.setItem(key,toggle.checked?'1':'0');}catch{}
   page=0;renderPool();renderSelection();
   say(label+(toggle.checked?' shown':' hidden')+' in the roster.');
  });
 }
 dialog.addEventListener('cancel',e=>{
  if(!selection)return;
  e.preventDefault();
  const id=selection;selection='';renderSelection();
  [...dialog.querySelectorAll('[data-mon]')].find(el=>el.dataset.mon===id)?.focus({preventScroll:true});
 });
 function loadCategory(key,catalog){
  category=categories.some(c=>c.key===key)?key:defaultCategory;
  categorySelect.value=category;
  const info=categoryInfo(),matches=roster.filter(info.matches);
  mon=new Map(matches.map(p=>[p.id,p]));
  index=indexDex(catalog,matches);
  const previous=inMemory.get(category)??record(readStorage(storageKey).boards)[category]??
   (category===defaultCategory?readStorage(legacyKey):null);
  board=cleanBoard(previous,mon);
  if(!histories.has(category))histories.set(category,[]);
  history=histories.get(category);
  resetDrag();selection='';page=0;search.value='';render();scroll.scrollTop=0;
 }
 categorySelect.addEventListener('change',()=>{
  const catalog=getCatalog();if(!catalog)return;
  loadCategory(categorySelect.value,catalog);
  try{const saved=readStorage(storageKey);localStorage.setItem(storageKey,JSON.stringify({...saved,active:category}));}catch{}
  say(categoryInfo().name+' board. '+mon.size+' Pokémon.');
 });
 let catalogSource;
 function open(){
  const catalog=getCatalog();if(!catalog?.species?.length||dialog.open)return;
  if(catalog!==catalogSource){histories=new Map();catalogSource=catalog;}
  roster=buildTierRoster(catalog.species);
  categories=categoriesFor(roster);
  const option=c=>'<option value="'+safe(c.key)+'">'+safe(c.name)+'</option>';
  categorySelect.innerHTML=categories.filter(c=>!c.group).map(option).join('')+['Rarity','Region of origin'].map(group=>{
   const entries=categories.filter(c=>c.group===group);
   return entries.length?'<optgroup label="'+group+'">'+entries.map(option).join('')+'</optgroup>':'';
  }).join('');
  focusSource=document.activeElement;loadCategory(readStorage(storageKey).active||category,catalog);
  dialog.showModal();requestPortraits();
 }
 opener.addEventListener('click',()=>{
  open();
  if(dialog.open&&location.hash!=='#tier-maker')window.history.replaceState(null,'','#tier-maker');
 });
 dialog.addEventListener('close',()=>{
  resetDrag();
  if(location.hash==='#tier-maker')window.history.replaceState(null,'',location.pathname+location.search);
  (focusSource instanceof HTMLElement&&focusSource!==document.body?focusSource:opener).focus({preventScroll:true});
 });
 return {open};
}

async function downloadBoard(board,mon,portrait,categoryName){
 const canvas=document.createElement('canvas');
 const columns=12,tile=68,label=74,top=56,rows=tiers.map(([rank,color])=>({rank,color,ids:board[rank].slice()}));
 const rowHeight=ids=>Math.max(1,Math.ceil(ids.length/columns))*tile;
 canvas.width=label+columns*tile;canvas.height=top+rows.reduce((sum,r)=>sum+rowHeight(r.ids),0)+34;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#191919';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle='#fff';ctx.font='bold 23px system-ui';ctx.textBaseline='middle';ctx.fillText('ClashLab · '+categoryName+' Tier List',16,top/2,canvas.width-32);
 const sprites=new Map(await Promise.all(rows.flatMap(r=>r.ids).map(async id=>{
  const p=mon.get(id),src=portrait(p.imageId??id,p.portrait);
  if(src==='./mark.svg')return [id,null];
  const img=new Image();img.src=src;
  try{await img.decode();return [id,img];}catch{return [id,null];}
 })));
 let y=top;
 for(const {rank,color,ids} of rows){
  const height=rowHeight(ids);
  ctx.fillStyle=color;ctx.fillRect(0,y,label-2,height-2);
  ctx.fillStyle='#171717';ctx.font='bold 27px system-ui';ctx.textAlign='center';ctx.fillText(rank,label/2,y+height/2);
  ids.forEach((id,i)=>{
   const x=label+i%columns*tile,dy=y+Math.floor(i/columns)*tile;
   ctx.fillStyle='#303030';ctx.fillRect(x,dy,tile-2,tile-2);
   const img=sprites.get(id),frame=44;
   if(img){const scale=38/Math.max(img.naturalHeight,img.naturalWidth);const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    ctx.imageSmoothingEnabled=false;ctx.drawImage(img,x+(tile-w)/2,dy+25-h/2,w,h);}
   ctx.strokeStyle=rarityBorder(mon.get(id));ctx.lineWidth=2;
   ctx.strokeRect(x+(tile-frame)/2,dy+25-frame/2,frame,frame);
   ctx.fillStyle='#fff';ctx.font='10px system-ui';ctx.fillText(mon.get(id).name,x+tile/2,dy+55,tile-5);
  });
  y+=height;
 }
 ctx.fillStyle='#ddd';ctx.textAlign='left';ctx.font='12px system-ui';ctx.fillText('ClashLab • Manual ranking',16,y+16);
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Image export failed')),'image/png'));
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='clashlab-'+categoryName.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-tier-list.png';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
