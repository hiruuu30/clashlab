import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createContext,runInContext} from 'node:vm';

const local = f => readFileSync(new URL('../'+f,import.meta.url),'utf8');
const liveDir = process.env.POKECLASH_LIVE_ASSETS;

test('attack-only coverage and signature priority do not change defenses or forced Drive specials', () => {
  const ctx=createContext({self:{},postMessage(){},importScripts(){throw Error('Mock worker');}});
  runInContext(local('battle-worker.js'),ctx);
  const {normal,special,forced,defense}=runInContext(`(() => {
    const mythic={types:['dragao','gelo'],attackTypes:attackTypes(['dragao','gelo'],'fogo'),signatureType:'gelo'};
    return {normal:attackPool(mythic),special:attackPool(mythic,true),
      forced:attackPool({...mythic,combat:{specialType:'agua'}},true),defense:mythic.types};
  })()`,ctx);
  assert.deepEqual([...normal],['dragao','gelo','fogo']);
  assert.deepEqual([...special],['gelo','dragao','gelo','fogo']);
  assert.deepEqual([...forced],['agua']);
  assert.deepEqual([...defense],['dragao','gelo']);
});

test('official live engine: both fusions apply Overdrive, coverage and Ice status', {skip:!liveDir}, () => {
  const messages=[];
  const ctx=createContext({postMessage:msg=>messages.push(msg)});
  ctx.self=ctx;ctx.window=ctx;
  ctx.importScripts=(...urls)=>urls.forEach(url=>{
    const f=url.split('?')[0].split('/').pop();
    runInContext(f==='battle-runtime.js'?local(f):readFileSync(join(liveDir,f),'utf8'),ctx,{filename:f});
  });
  runInContext(local('battle-worker.js'),ctx);
  const catalog=messages.find(m=>m.type==='ready');
  assert.ok(catalog,messages.find(m=>m.type==='load-error')?.message);
  for(const [id,type,name] of [['0646f02','fogo','Ice Burn'],['0646f01','eletrico','Freeze Shock']]){
    const mon=catalog.species.find(p=>p.id===id);
    assert.equal(mon.offenseType,type);
    assert.deepEqual([...mon.types],['dragao','gelo']);
    assert.equal(mon.moves.find(m=>m.type==='gelo').special,name);
  }
  const report=runInContext(`(() => {
    const {build}=createBattleRuntime(self), config={mode:'sandbox', tactics:['equilibrado','equilibrado'], teams:[[{id:'0646f02',lv:50},{id:'0646f01',lv:50}],[{id:'0506',lv:50}]]};
    const g=build(config,12);
    for(let n=0;n<70;n++)g.step([],[]);
    const w=g.sides[0].team[0],b=g.sides[0].team[1],target=g.sides[1].team[0];
    const meter=g.sides[0].meter;
    const whiteFire=g.aT(w,{types:['aco']},false), blackElectric=g.aT(b,{types:['agua']},false);
    const whiteIce=g.aT(w,{types:['dragao']},true);
    g.status(target,'burn'); g.status(target,'para');
    const status=!!target.burnT&&target.para;
    const immune=g.makeMon({id:'0004',lv:50},1,0);g.status(immune,'burn');
    return {meter,whiteFire,blackElectric,whiteIce,status,burnImmune:!immune.burnT};
  })()`,ctx);
  assert.ok(report.meter>=.5);
  assert.equal(report.whiteFire,'fogo');
  assert.equal(report.blackElectric,'eletrico');
  assert.equal(report.whiteIce,'gelo');
  assert.equal(report.status,true);
  assert.equal(report.burnImmune,true);
});
