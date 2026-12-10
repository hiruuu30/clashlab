import {compileDexQuery,indexDex,scoreDex} from './dex-search.mjs';

export const tiers = [
 ['S','#ff7f7f'],['A','#ffbf7f'],['B','#ffdf7f'],
 ['C','#ffff7f'],['D','#bfff7f'],['F','#7fff7f']
];
const labels=tiers.map(([label])=>label);
const emptyBoard=()=>Object.fromEntries(labels.map(t=>[t,[]]));
const safe=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storageKey='clashlab-tier-board-v1';
const pageSize=30;

export function cleanBoard(saved,valid){
 const next=emptyBoard(),seen=new Set();
 for(const t of labels){
  if(!Array.isArray(saved?.[t]))continue;
  for(const id of saved[t])if(valid.has(id)&&!seen.has(id)){seen.add(id);next[t].push(id);}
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
 <div class="tier-scroll">
  <p class="tier-instructions">Drag a Pokémon onto a row, or tap its tile and pick a tier.</p>
  <div class="tier-board" data-board aria-label="Pokémon tier board"></div>
  <section class="tier-library" aria-labelledby="tier-library-title" data-tier="">
   <div class="tier-library-head"><div><h3 id="tier-library-title">Unranked Pokémon</h3><p data-total></p></div><label class="tier-search">Search the roster<input type="search" data-search placeholder="Name or Dex number" maxlength="100" autocomplete="off"></label></div>
   <div class="tier-pool" data-pool></div>
   <nav class="tier-pages" aria-label="Pokémon result pages"><button class="tier-button" type="button" data-prev>‹ Prev</button><span data-page></span><button class="tier-button" type="button" data-next>Next ›</button></nav>
  </section>
 </div>
 <div class="tier-dock"><div class="tier-selection" data-selection hidden></div>
  <div class="tier-actions"><button type="button" class="tier-button" data-undo disabled>Undo</button><button type="button" class="tier-button" data-reset>Reset</button><button type="button" class="tier-button tier-download" data-download>Download PNG</button></div>
 </div><span class="tier-sr" data-status role="status" aria-live="polite"></span>`;
 document.body.append(dialog);
 const $=s=>dialog.querySelector(s);
 const search=$('[data-search]'),pool=$('[data-pool]'),boardEl=$('[data-board]'),picker=$('[data-selection]'),scroll=$('.tier-scroll'),library=$('.tier-library');
 let mon=new Map(),index,board=emptyBoard(),page=0,selection='',dragging='',history=[],rowsById=new Map(),persisted=true,focusSource=null,exporting=false;
 const say=message=>{$('[data-status]').textContent=message;};
 const button=(id,rank)=>{
  const name=mon.get(id).name;
  return '<button class="tier-tile" type="button" draggable="true" data-mon="'+safe(id)+'" title="'+safe(name)+'" aria-label="'+safe(name+(rank?', Tier '+rank:''))+'" aria-pressed="'+(selection===id)+'"><img data-portrait="'+safe(id)+'" src="'+safe(portrait(id))+'" alt="" width="44" height="44" draggable="false"><span>'+safe(name)+'</span></button>';
 };
 function renderBoard(){
  rowsById=new Map(labels.flatMap(t=>board[t].map(id=>[id,t])));
  boardEl.innerHTML=tiers.map(([t,color])=>'<section class="tier-row" aria-label="Tier '+t+'" data-tier="'+t+'" style="--tier:'+color+'"><button class="tier-label" type="button" data-rank="'+t+'" aria-label="Place selected Pokémon in tier '+t+'" aria-disabled="'+!selection+'">'+t+'</button><div class="tier-row-tiles">'+board[t].map(id=>button(id,t)).join('')+'</div></section>').join('');
 }
 function renderPool(){
  const q=compileDexQuery(search.value);
  const results=[...mon.values()].filter(p=>!rowsById.has(p.id)).map(p=>[p,scoreDex(index.get(p.id),q)]).filter(([,score])=>score>=0);
  if(q.q)results.sort((a,b)=>b[1]-a[1]);
  const pages=Math.max(1,Math.ceil(results.length/pageSize));
  page=Math.min(page,pages-1);
  pool.innerHTML=results.slice(page*pageSize,(page+1)*pageSize).map(([p])=>button(p.id,'')).join('')||
   '<p class="tier-empty">'+(q.q?'No unranked Pokémon match this search.':'No unranked Pokémon left.')+'</p>';
  $('[data-total]').textContent=results.length+' '+(q.q?'matches': 'left to rank');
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
  try{localStorage.setItem(storageKey,JSON.stringify(board));persisted=true;}
  catch{persisted=false;}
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
   try{await downloadBoard(board,mon,portrait);say('Tier list PNG ready.');}
   catch{say('Could not export the image. Try again.');window.alert('Could not export the tier list. Please try again.');}
   finally{exporting=false;renderSelection();}
  }
 });
 search.addEventListener('input',()=>{page=0;renderPool();});
 dialog.addEventListener('cancel',e=>{
  if(!selection)return;
  e.preventDefault();
  const id=selection;selection='';renderSelection();
  [...dialog.querySelectorAll('[data-mon]')].find(el=>el.dataset.mon===id)?.focus({preventScroll:true});
 });
 function open(){
  const catalog=getCatalog();if(!catalog||dialog.open)return;
  const sameRoster=mon.size>0&&catalog.species.length===mon.size&&catalog.species.every(p=>mon.has(String(p.id)));
  const entries=catalog.species.map(p=>({...p,id:String(p.id),key:String(p.id)}));
  mon=new Map(entries.map(p=>[p.id,p]));
  index=indexDex(catalog,entries);
  let previous=board;
  try{const saved=localStorage.getItem(storageKey);if(saved)previous=JSON.parse(saved);}
  catch{}
  board=cleanBoard(previous,mon);
  if(!sameRoster)history=[];
  selection='';page=0;search.value='';focusSource=document.activeElement;
  render();dialog.showModal();scroll.scrollTop=0;requestPortraits();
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

async function downloadBoard(board,mon,portrait){
 const canvas=document.createElement('canvas');
 const columns=12,tile=68,label=74,top=56,rows=tiers.map(([rank,color])=>({rank,color,ids:board[rank].slice()}));
 const rowHeight=ids=>Math.max(1,Math.ceil(ids.length/columns))*tile;
 canvas.width=label+columns*tile;canvas.height=top+rows.reduce((sum,r)=>sum+rowHeight(r.ids),0)+34;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#191919';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle='#fff';ctx.font='bold 23px system-ui';ctx.textBaseline='middle';ctx.fillText('ClashLab · Pokémon Tier List',16,top/2);
 const sprites=new Map(await Promise.all(rows.flatMap(r=>r.ids).map(async id=>{
  const src=portrait(id);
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
   const img=sprites.get(id);
   if(img){const scale=43/Math.max(img.naturalHeight,img.naturalWidth);const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    ctx.imageSmoothingEnabled=false;ctx.drawImage(img,x+(tile-w)/2,dy+24-h/2,w,h);}
   ctx.fillStyle='#fff';ctx.font='10px system-ui';ctx.fillText(mon.get(id).name,x+tile/2,dy+55,tile-5);
  });
  y+=height;
 }
 ctx.fillStyle='#ddd';ctx.textAlign='left';ctx.font='12px system-ui';ctx.fillText('ClashLab • Manual ranking',16,y+16);
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Image export failed')),'image/png'));
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='clashlab-pokemon-tier-list.png';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
