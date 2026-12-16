import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../battle-runtime.js',import.meta.url),'utf8');
function setup(){
  const form={n:'ATTACK',it:'power-bracer',st:{atk:154},fx:{dmg:1.22}};
  const w={FORMS:{'0386':{'power-bracer':{id:'0386f01'}}}};
  runInNewContext(source,w);
  const runtime=w.createBattleRuntime({
    GD:{SPECIES:{'0386':{name:'Deoxys'}},learnOf:()=>[],innateOf:()=>undefined,MEGA_SP:{},MEGA_SP2:{}},
    VE:{},EconCore:()=>({
      CFG:{arena:{cups:[]},league:{ranks:[]},items:[{r:1}]},FORM_PICK:{'0386':{atk:form}},
      heldFx:it=>it?{k:'choice-band',basic:1.5}:null,
      formFx:(hb,_,k)=>({...hb,fm:k,fk:form.it,st:form.st,...form.fx}),
      heldMega:()=>undefined,itemLv:()=>0,
    })
  });
  return runtime;
}
test('selectable form layers on top of an independent held item',()=>{
  const r=setup(),hb=r.buildHeld({k:0,r:1},'0386','atk');
  assert.equal(hb.k,'choice-band');
  assert.equal(hb.basic,1.5);
  assert.equal(hb.dmg,1.22);
  assert.equal(r.buildHeld({k:0,r:1},'0386','').fm,undefined);
  assert.equal(r.buildHeld(null,'0386','constructor'),null);
  assert.equal(r.picked('0386','atk').name,'Deoxys (Attack Forme)');
});
test('arena preloads selected forme sprite even with no held item',()=>{
  const r=setup(),ids=r.spriteIds({mode:'sandbox',teams:[[{id:'0386',lv:50,pickedForm:'atk'}],[]]});
  assert.deepEqual([...ids],['0386','0386f01']);
});
