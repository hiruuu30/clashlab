import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanBoard,moveTile} from '../tier-maker.mjs';

const roster=new Map(['garchomp','black-kyurem','white-kyurem','mamoswine'].map(id=>[id,true]));
test('restores only valid and unique saved Pokémon',()=>{
 assert.deepEqual(cleanBoard({S:['garchomp','stale','garchomp'],A:['garchomp','black-kyurem'],B:'bad',Z:['mamoswine']},roster),
  {S:['garchomp'],A:['black-kyurem'],B:[],C:[],D:[],F:[]});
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
