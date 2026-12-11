import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const RELEASE={version:'9.9.9',id:'a'.repeat(64),assets:{}};

function fixture({active=true,channelAvailable=true,postThrows=false}={}){
  const handlers=new Map(),timers=new Map(),channels=[],probes=[],order=[];
  let timerID=0,skips=0;
  class Channel {
    constructor(){
      this.port1={onmessage:null,closed:false,close(){this.closed=true;}};
      this.port2={closed:false,close(){this.closed=true;},postMessage:data=>{
        if(!this.port1.closed)this.port1.onmessage?.({data});
      }};
      channels.push(this);
    }
  }
  const old=active?{
    state:'activated',postMessage(message,ports){
      probes.push({message,ports});order.push('probe');
      if(postThrows)throw new Error('The previous worker stopped');
    },
  }:null;
  const self={
    registration:{scope:'https://example.test/Pista/',active:old,waiting:{}},
    location:{origin:'https://example.test'},
    addEventListener(type,handler){handlers.set(type,handler);},
    skipWaiting(){skips++;order.push('skip');return Promise.resolve();},
  };
  const context={
    self,PISTA_RELEASE:RELEASE,URL,Response,importScripts(){},
    setTimeout(callback,ms){const id=++timerID;timers.set(id,{callback,ms});return id;},
    clearTimeout(id){timers.delete(id);},
    caches:{open:async()=>({put:async()=>{}})},
    ...(channelAvailable?{MessageChannel:Channel}:{}),
  };
  vm.runInNewContext(source,context,{filename:'sw.js'});
  function dispatch(type,data,ports=[]){
    const waits=[];
    handlers.get(type)({data,ports,waitUntil(promise){waits.push(promise);}});
    return {waits,done:Promise.all(waits)};
  }
  return {dispatch,channels,timers,probes,order,
    reply(data={type:'PISTA_VERSION',version:'3.8.1',id:'b'.repeat(64)}){
      assert.equal(probes.length,1,'One bounded liveness probe is sufficient');
      probes[0].ports[0].postMessage(data);
    },
    expire(){
      assert.equal(timers.size,1);
      const [id,timer]=timers.entries().next().value;
      assert.equal(timer.ms,250,'Legacy fallback must remain bounded to 250 ms');
      timers.delete(id);timer.callback();
    },
    get skips(){return skips;}};
}

function closed(f){
  assert.equal(f.timers.size,0,'The handoff timer must be cancelled');
  for(const channel of f.channels){
    assert.equal(channel.port1.closed,true);assert.equal(channel.port2.closed,true);
  }
}

test('explicit activation waits for one old-worker reply and then closes both ports and its timer',async()=>{
  const f=fixture(),request=f.dispatch('message',{type:'SKIP_WAITING'});
  assert.equal(f.probes.length,1);assert.equal(f.probes[0].message.type,'GET_VERSION');
  assert.equal(f.skips,0,'Native activation starts only after the handoff reply or bounded fallback');
  f.reply();await request.done;
  assert.deepEqual(f.order,['probe','skip']);assert.equal(f.skips,1);closed(f);
});

test('a legacy worker without a reply falls back once after 250 ms and cannot revive closed ports',async()=>{
  const f=fixture(),request=f.dispatch('message',{type:'SKIP_WAITING'});
  assert.equal(f.skips,0);
  f.reply({type:'UNRELATED_MESSAGE'});assert.equal(f.skips,0);
  f.expire();await request.done;
  assert.equal(f.skips,1);closed(f);
  f.reply();await Promise.resolve();
  assert.equal(f.skips,1,'A late reply must not request activation again');
});

test('a first installation and version queries never request automatic activation',async()=>{
  const f=fixture();
  await f.dispatch('install').done;
  let response;
  await f.dispatch('message',{type:'GET_VERSION'},[{postMessage(data){response=data;}}]).done;
  await f.dispatch('message',{type:'UNKNOWN'}).done;
  assert.equal(response.type,'PISTA_VERSION');assert.equal(response.id,RELEASE.id);
  assert.equal(f.probes.length,0);assert.equal(f.skips,0);assert.equal(f.timers.size,0);
});

test('no active worker requires no liveness channel or wait before an explicit activation',async()=>{
  const f=fixture({active:false});
  await f.dispatch('message',{type:'SKIP_WAITING'}).done;
  assert.equal(f.probes.length,0);assert.equal(f.channels.length,0);
  assert.equal(f.skips,1);closed(f);
});

test('a missing MessageChannel still permits an explicitly requested activation',async()=>{
  const f=fixture({channelAvailable:false});
  await f.dispatch('message',{type:'SKIP_WAITING'}).done;
  assert.equal(f.probes.length,0);assert.equal(f.skips,1);closed(f);
});

test('a stopped old worker that throws during the probe cannot prevent activation or leak the channel',async()=>{
  const f=fixture({postThrows:true});
  await f.dispatch('message',{type:'SKIP_WAITING'}).done;
  assert.equal(f.probes.length,1);assert.equal(f.skips,1);closed(f);
});

test('concurrent explicit activation messages share the same bounded probe and native request',async()=>{
  const f=fixture(),first=f.dispatch('message',{type:'SKIP_WAITING'}),second=f.dispatch('message',{type:'SKIP_WAITING'});
  assert.equal(f.probes.length,1);assert.equal(f.skips,0);
  assert.strictEqual(first.waits[0],second.waits[0]);
  f.reply();await Promise.all([first.done,second.done]);
  assert.equal(f.skips,1);closed(f);
});
