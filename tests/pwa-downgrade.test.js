import test from 'node:test';
import assert from 'node:assert/strict';
import {createPwaManager,APP_VERSION,APP_RELEASE_ID} from '../pwa.js';

const CURRENT={version:APP_VERSION,id:APP_RELEASE_ID};
const OLD_ACTIVE={version:'3.7.0',id:'b'.repeat(64)};
const OLD_WAITING={version:'3.8.0',id:'c'.repeat(64)};

class MessageChannelFixture {
  constructor(){
    this.port1={onmessage:null,closed:false,close(){this.closed=true;}};
    this.port2={close(){},postMessage:data=>queueMicrotask(()=>{
      if(!this.port1.closed)this.port1.onmessage?.({data});
    })};
  }
}

class WorkerFixture extends EventTarget {
  constructor(release,state='activated'){
    super();
    Object.assign(this,{release,state,skipRequests:0,versionRequests:0});
  }
  postMessage(message,ports){
    if(message.type==='GET_VERSION'){
      this.versionRequests++;
      ports[0].postMessage({type:'PISTA_VERSION',...this.release});
    }
    if(message.type==='SKIP_WAITING')this.skipRequests++;
  }
}

// Models an older controller left behind by a bypassed navigation, or an older
// completely installed worker from a rollback/stale deployment.  No internal
// PWA functions are replaced; the tests use the public start/apply APIs.
function fixture({active=CURRENT,waiting=null,remote=CURRENT,metadataFailure=false}={}){
  const win=new EventTarget(),doc=new EventTarget(),display=new EventTarget();
  const sw=new EventTarget(),reg=new EventTarget();
  display.matches=false;doc.visibilityState='visible';
  reg.active=new WorkerFixture(active);
  reg.waiting=waiting?new WorkerFixture(waiting,'installed'):null;
  reg.installing=null;sw.controller=reg.active;
  reg.update=async()=>reg;
  sw.register=async()=>reg;
  sw.getRegistration=async()=>reg;
  let reloads=0,snapshots=0;
  Object.assign(win,{
    document:doc,navigator:{serviceWorker:sw,onLine:true},isSecureContext:true,
    matchMedia:()=>display,MessageChannel:MessageChannelFixture,
    AbortController,setTimeout,clearTimeout,
    location:{reload(){reloads++;}},
    fetch:async()=>{
      if(metadataFailure)throw new Error('Temporary version.json failure');
      return {ok:true,json:async()=>remote};
    },
  });
  const states=[];
  const manager=createPwaManager({environment:win,baseURL:'https://example.test/Pista/',
    timeout:100,messageTimeout:10,retryDelay:1,
    beforeReload:()=>{snapshots++;return true;},onChange:value=>states.push(value)});
  return {manager,reg,sw,states,get reloads(){return reloads;},get snapshots(){return snapshots;}};
}

test('a newer page never reloads an older active worker when version metadata is unavailable',async t=>{
  const f=fixture({active:OLD_ACTIVE,metadataFailure:true});
  t.after(()=>f.manager.destroy());
  await f.manager.start();
  assert.notEqual(f.manager.getState().status,'available',
    'Different release hashes alone must not advertise an older controller as an update');
  assert.equal(await f.manager.applyUpdate(),false);
  assert.equal(f.reloads,0,'The click must not navigate back into the older cached app');
  assert.equal(f.snapshots,0,'No reload preparation is needed for a rejected downgrade');
  assert.equal(f.reg.active.skipRequests,0);
  assert.equal(f.sw.controller.release.id,OLD_ACTIVE.id);
  assert.ok(f.reg.active.versionRequests>0,'The actual controller response was inspected');
  assert.equal(f.states.some(s=>s.status==='available'&&s.updateVersion===OLD_ACTIVE.version),false);
});

test('a completely installed older update is rejected even when the network manifest advertises it',async t=>{
  const f=fixture({waiting:OLD_WAITING,remote:OLD_WAITING});
  t.after(()=>f.manager.destroy());
  const old=f.reg.waiting;
  await f.manager.start();
  assert.notEqual(f.manager.getState().status,'available');
  assert.equal(await f.manager.applyUpdate(),false);
  assert.equal(old.skipRequests,0,'Never activate an older waiting app shell');
  assert.equal(f.reloads,0);
  assert.equal(f.snapshots,0);
  assert.equal(f.reg.waiting,old,'Keep the existing browser registration intact');
  assert.equal(f.sw.controller.release.id,CURRENT.id);
  assert.equal(f.states.some(s=>s.status==='available'&&s.updateVersion===OLD_WAITING.version),false);
});
