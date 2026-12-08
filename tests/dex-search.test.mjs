import test from 'node:test';
import assert from 'node:assert/strict';
import {entriesFor,filterDex} from '../clashdex.js';
const base={types:['ice'],rarity:'Mythic',role:'Attacker',ability:'Pressure',learn:['pr'],mega:[],innate:'pr',hp:50};
const species=[{...base,id:'0646',name:'Kyurem'},{...base,id:'0646f01',name:'Black Kyurem',ranged:true},
 {...base,id:'0646f02',name:'White Kyurem'}, {...base,id:'0600',name:'Abomasnow',learn:[],innate:'',ability:'Snow Warning'},
 {...base,id:'0001',name:'Flabébé',types:['fairy'],learn:[],innate:''},
 {...base,id:'0010',name:'Mega Test',megaForms:[{form:1,name:'Mega Test X'}]}];
const c={species,types:{ice:'Ice',fairy:'Fairy'},skills:{pr:'Protect'}};
const e=entriesFor(c),filter=(q,rest={})=>filterDex(c,e,{q,forms:'base',sort:'relevance',dir:'asc',...rest});
const first=q=>filter(q)[0]?.name;
test('exact, reversed, and joined names come first',()=>{
 for(const q of ['black kyurem','Kyurem Black','blackkyurem','BLACK—KYUREM'])assert.equal(first(q),'Black Kyurem');
 assert.equal(first('white kyur'),'White Kyurem');
 assert.equal(first('kyurem'),'Kyurem');
 assert.equal(first('FLABEBE'),'Flabébé');
});
test('recognizes a single typo without matching unrelated names',()=>{
 assert.equal(first('kyruem white'),'White Kyurem');
 assert.equal(first('black kyure'),'Black Kyurem');
 assert.equal(filter('zzzzzzz').length,0);
});
test('Dex number is exact, zero padded numbers and fusion IDs work',()=>{
 assert.deepEqual(filter('#0646').map(p=>p.name),['Kyurem','Black Kyurem','White Kyurem']);
 assert.equal(first('646f01'),undefined);
 assert.equal(first('0646f01'),'Black Kyurem');
 assert.equal(filter('#46').length,0);
});
test('ability, skill and type still match; existing filters and sorts apply',()=>{
 assert.equal(first('snow warning'),'Abomasnow');
 assert.equal(filter('protect',{ranged:'ranged'})[0]?.name,'Black Kyurem');
 assert.deepEqual(filter('ice kyurem',{sort:'name',dir:'desc'}).map(p=>p.name),['White Kyurem','Kyurem','Black Kyurem']);
 assert.equal(filter('black kyurem',{type:'fairy'}).length,0);
 assert.equal(filter('test x',{forms:'mega'})[0]?.name,'Mega Test X');
});

test('auto form browsing only includes variants when searching',()=>{
 assert.equal(filter('',{forms:'auto'}).some(p=>p.kind==='mega'),false);
 assert.equal(filter('mega test x',{forms:'auto'})[0]?.name,'Mega Test X');
});
