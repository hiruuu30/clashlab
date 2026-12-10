import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanBoard,moveTile,dexRegion,categoriesFor,isBaseEvolution,rarityBorder} from '../tier-maker.mjs';

const roster=new Map(['garchomp','black-kyurem','white-kyurem','mamoswine'].map(id=>[id,true]));
test('restores only valid and unique saved Pokémon',()=>{
 assert.deepEqual(cleanBoard({S:['garchomp','stale','garchomp'],A:['garchomp','black-kyurem'],B:'bad',Z:['mamoswine']},roster),
  {S:['garchomp'],A:['black-kyurem'],B:[],C:[],D:[]});
});
test('move and unrank keep each Pokémon in at most one tier',()=>{
 const before=cleanBoard({S:['garchomp'],A:['black-kyurem']},roster);
 const after=moveTile(before,'garchomp','A');
 assert.deepEqual(before.S,['garchomp']);
 assert.deepEqual(after.S,[]);
 assert.deepEqual(after.A,['black-kyurem','garchomp']);
 assert.deepEqual(moveTile(after,'black-kyurem','').A,['garchomp']);
});
test('drop before a tile reorders, including moves within one row',()=>{
 const before=cleanBoard({S:['garchomp','white-kyurem'],A:['black-kyurem']},roster);
 const after=moveTile(before,'black-kyurem','S','white-kyurem');
 assert.deepEqual(after.S,['garchomp','black-kyurem','white-kyurem']);
 assert.deepEqual(moveTile(after,'white-kyurem','S','garchomp').S,['white-kyurem','garchomp','black-kyurem']);
 assert.equal(moveTile(after,'white-kyurem','S','white-kyurem'),after);
 assert.equal(moveTile(after,'white-kyurem','Z'),after);
});

test('legacy F entries move to the end of D without duplicates',()=>{
 const old={S:['garchomp'],D:['mamoswine'],F:['white-kyurem','mamoswine','garchomp']};
 assert.deepEqual(cleanBoard(old,roster),{S:['garchomp'],A:[],B:[],C:[],D:['mamoswine','white-kyurem']});
 assert.deepEqual(cleanBoard({F:['black-kyurem']},roster).D,['black-kyurem']);
});
test('rarity matches game labels while region matches National Dex origin',()=>{
 const entries=[{id:'0150',rarity:'Legendary'},{id:'0248',rarity:'Epic'},
  {id:'0646f01',rarity:'Mythic'},{id:'000001',rarity:'Epic'}];
 const categories=Object.fromEntries(categoriesFor(entries).map(c=>[c.key,c]));
 assert.deepEqual(entries.filter(categories['rarity:Legendary'].matches).map(p=>p.id),['0150']);
 assert.deepEqual(entries.filter(categories['rarity:Epic'].matches).map(p=>p.id),['0248','000001']);
 assert.deepEqual(entries.filter(categories['region:Kanto'].matches).map(p=>p.id),['0150']);
 assert.deepEqual(entries.filter(categories['region:Johto'].matches).map(p=>p.id),['0248']);
 assert.deepEqual(entries.filter(categories['region:Unova'].matches).map(p=>p.id),['0646f01']);
 assert.equal(categories['region:Paldea'],undefined);
});
test('National Dex crossover and special IDs do not leak across categories',()=>{
 for(const [id,name] of [[151,'Kanto'],[152,'Johto'],[251,'Johto'],[252,'Hoenn'],
  [807,'Alola'],[808,''],[809,''],[810,'Galar'],[898,'Galar'],[899,'Hisui'],[905,'Hisui'],[906,'Paldea'],
  ['custom_0150',''],['2001',''],['0000','']])assert.equal(dexRegion(id),name);
});

test('base filter only matches first-stage Pokémon with an evolution',()=>{
 assert.equal(isBaseEvolution({previous:null,evolutions:[{to:'0002'}]}),true);
 assert.equal(isBaseEvolution({previous:'0001',evolutions:[{to:'0003'}]}),false);
 assert.equal(isBaseEvolution({previous:'0002',evolutions:[]}),false);
 assert.equal(isBaseEvolution({previous:null,evolutions:[]}),false);
 assert.equal(isBaseEvolution({previous:null,evolutions:[{}]}),false);
 assert.equal(isBaseEvolution(null),false);
});
test('portrait borders use validated game rarity colors',()=>{
 assert.equal(rarityBorder({rarityColor:'#ffcb05'}),'#ffcb05');
 assert.equal(rarityBorder({rarityColor:'#ABC'}),'#ABC');
 assert.equal(rarityBorder({rarityColor:'#b57bff; color:red'}),'#777');
 assert.equal(rarityBorder(null),'#777');
});
