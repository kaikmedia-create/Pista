import test from 'node:test';
import assert from 'node:assert/strict';
import {createPwaManager,APP_VERSION,APP_RELEASE_ID} from '../pwa.js';

const CURRENT={version:APP_VERSION,id:APP_RELEASE_ID};
const NEXT={version:'9.9.9',id:'a'.repeat(64)};
class Channel {
  constructor(){
    this.port1={onmessage:null,closed:false,close(){this.closed=true;}};
    this.port2={close(){},postMessage:data=>queueMicrotask(()=>{
      if(!this.port1.closed)this.port1.onmessage?.({data});
    })};
  }
}

function activatingController(release,{claimAfter=null}={}){
  const win=new EventTarget(),doc=new EventTarget(),sw=new EventTarget();
  const reg=new EventTarget(),worker=new EventTarget();
  let versionRequests=0,skipRequests=0,saves=0,reloads=0,updates=0;
  // clients.claim() has already attached this page. Cache cleanup keeps the
  // activation event open. No statechange/controllerchange is ever emitted.
  Object.defineProperty(worker,'state',{value:'activating'});
  worker.postMessage=(message,ports)=>{
    if(message.type==='GET_VERSION'){
      versionRequests++;
      ports[0].postMessage({type:'PISTA_VERSION',...release});
    }else if(message.type==='SKIP_WAITING')skipRequests++;
  };
  reg.active=worker;reg.waiting=null;reg.installing=null;sw.controller=worker;
  if(claimAfter!==null){
    const previous=new EventTarget();previous.state='activated';
    previous.postMessage=(message,ports)=>{
      if(message.type==='GET_VERSION')ports[0].postMessage({type:'PISTA_VERSION',...CURRENT});
    };
    sw.controller=previous;
    setTimeout(()=>{
      sw.controller=worker;
      sw.dispatchEvent(new Event('controllerchange'));
    },claimAfter);
  }
  reg.update=async()=>{updates++;return reg;};sw.register=async()=>reg;sw.getRegistration=async()=>reg;
  doc.visibilityState='visible';
  Object.assign(win,{
    document:doc,navigator:{serviceWorker:sw,onLine:true},isSecureContext:true,
    MessageChannel:Channel,AbortController,setTimeout,clearTimeout,
    matchMedia:()=>({matches:false}),
    fetch:async()=>({ok:true,json:async()=>release}),
    location:{reload(){reloads++;}},
  });
  const manager=createPwaManager({environment:win,baseURL:'https://example.test/Pista/',
    timeout:80,messageTimeout:10,retryDelay:1,beforeReload:()=>{saves++;return true;}});
  return {manager,worker,get versionRequests(){return versionRequests;},
    get skipRequests(){return skipRequests;},get saves(){return saves;},get reloads(){return reloads;},
    get updates(){return updates;}};
}

test('a controlling activating worker with the exact current release completes the check without statechange',async t=>{
  const f=activatingController(CURRENT);t.after(()=>f.manager.destroy());
  const state=await f.manager.start();
  assert.equal(state.status,'current');
  assert.equal(f.worker.state,'activating','No activation-completion event was needed');
  assert.ok(f.versionRequests>0,'The controlling worker confirmed its release');
  assert.equal(f.skipRequests,0);
  assert.equal(f.saves,0);
  assert.equal(f.reloads,0);
});

test('a newer controlling activating worker is available and applies once without controllerchange or statechange',async t=>{
  const f=activatingController(NEXT);t.after(()=>f.manager.destroy());
  const state=await f.manager.start();
  assert.equal(state.status,'available');
  assert.equal(state.reloadReady,true);
  assert.equal(f.reloads,0,'Discovery alone must leave this tab open');
  assert.equal(await f.manager.applyUpdate(),true);
  assert.equal(f.worker.state,'activating');
  assert.ok(f.versionRequests>=2,'The target release was confirmed before reload');
  assert.equal(f.skipRequests,0,'The worker already controls this tab');
  assert.equal(f.saves,1);
  assert.equal(f.reloads,1);
});

test('controller ownership acquired during activation finishes the original check without an activation timeout or retry',async t=>{
  const f=activatingController(NEXT,{claimAfter:10});t.after(()=>f.manager.destroy());
  const state=await f.manager.start();
  assert.equal(state.status,'available');
  assert.equal(state.reloadReady,true);
  assert.equal(f.worker.state,'activating','Cleanup remains open after this worker claims the page');
  assert.equal(f.updates,1,'Claiming the page must release the original wait instead of timing out and retrying discovery');
  assert.ok(f.versionRequests>0);
  assert.equal(f.skipRequests,0);
  assert.equal(f.saves,0);
  assert.equal(f.reloads,0);
});
