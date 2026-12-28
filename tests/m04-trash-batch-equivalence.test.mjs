import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const moduleUrl = source => 'data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64');
const transport = moduleUrl(read('src/services/mutation-client.ts'));
const utilities = moduleUrl(read('src/services/media-utilities.ts'));
const {runTrashRestoreWrites, runConfirmedTrashDeleteWrites} = await import(moduleUrl(
  read('src/features/trash/runTrashMutations.ts')
    .replace('../../services/media-utilities',utilities)
    .replace('../../services/mutation-client',transport)
));

const keys = Array.from({length:26}, (_,i)=>'key-'+i);
const failed = (keys,error) => keys.map(key=>({key,error}));
const ok = payload => ({ok:true,json:async()=>payload});
const badJson = {ok:true,json:async()=>{throw Error('malformed JSON');}};

async function run(kind, input, responses) {
  const calls = [], succeeded = [], failures = [];
  const previous = globalThis.fetch;
  let pending = false;
  globalThis.fetch = async (url,options) => {
    assert.equal(pending,false,'requests must remain sequential');
    const chunk = JSON.parse(options.body).keys;
    assert.deepEqual(options,{
      method:'POST', credentials:'same-origin',
      headers:{'content-type':'application/json'}, body:JSON.stringify({keys:chunk}),
    });
    calls.push({url,chunk});
    const response = responses[calls.length-1];
    if (response instanceof Error) throw response;
    if (!response.ok) return response;
    pending = true;
    return {...response,json:async()=>{
      try {return await response.json();} finally {pending=false;}
    }};
  };
  try {
    await (kind==='restore'?runTrashRestoreWrites:runConfirmedTrashDeleteWrites)(input,succeeded,failures);
  } finally {globalThis.fetch=previous;}
  assert.deepEqual(calls,Array.from({length:Math.ceil(input.length/25)},(_,i)=>({
    url:'/api/trash/'+kind,chunk:input.slice(i*25,i*25+25),
  })));
  return {succeeded,failures};
}

test('restore continues after HTTP failure without accepting unconfirmed keys',async()=>{
  const last={key:keys[25]};
  assert.deepEqual(await run('restore',keys,[{ok:false},ok({restored:[last],failed:[]})]),
    {succeeded:[last],failures:failed(keys.slice(0,25),'restore_failed')});
});

test('delete continues after network failure and acknowledges only explicit keys',async()=>{
  assert.deepEqual(await run('delete',keys,[new Error('network'),ok({deletedKeys:[keys[25]],failed:[]})]),
    {succeeded:[keys[25]],failures:failed(keys.slice(0,25),'delete_failed')});
});

test('restore rejects malformed JSON, foreign keys, duplicates and still-trashed records',async()=>{
  for(const response of [badJson,ok({restored:[{key:'foreign'}],failed:[]}),
    ok({restored:[{key:'a'}],failed:[{key:'a',error:'x'}]}),
    ok({restored:[{key:'a',trashedAt:'now'}],failed:[]}),
    ok({restored:[{key:'a',driveTrashed:true}],failed:[]})]){
    assert.deepEqual(await run('restore',['a','b'],[response]),
      {succeeded:[],failures:failed(['a','b'],'unconfirmed_restore')});
  }
});

test('permanent delete rejects malformed JSON, duplicate and foreign acknowledgement',async()=>{
  for(const response of [badJson,ok({deletedKeys:['foreign'],failed:[]}),
    ok({deletedKeys:['a','a'],failed:[]}),ok({deletedKeys:['a'],failed:[{key:'a',error:'x'}]})]){
    assert.deepEqual(await run('delete',['a','b'],[response]),
      {succeeded:[],failures:failed(['a','b'],'unconfirmed_server_response')});
  }
});

test('partial successes preserve distinct policies, failure order and messages',async()=>{
  const item={key:'a',name:'photo'};
  assert.deepEqual(await run('restore',['a','b','c','d'],[ok({restored:[item],failed:[{key:'c',error:'denied'},{key:'b'}]})]),
    {succeeded:[item],failures:[{key:'c',error:'denied'},{key:'b',error:'restore_failed'},{key:'d',error:'unconfirmed_restore'}]});
  assert.deepEqual(await run('delete',['a','b','c','d'],[ok({deletedKeys:['a'],failed:[{key:'c',error:'denied'},{key:'b'}]})]),
    {succeeded:['a'],failures:[{key:'c',error:'denied'},{key:'b',error:'operation_failed'},{key:'d',error:'unconfirmed_server_result'}]});
});

test('empty input does not send a request',async()=>{
  for(const kind of ['restore','delete'])
    assert.deepEqual(await run(kind,[],[]),{succeeded:[],failures:[]});
});
