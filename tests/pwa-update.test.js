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
class Worker extends EventTarget {
  constructor(release,state='activated'){
    super();Object.assign(this,{release,state,versionRequests:0,skipRequests:0,dropReplies:0,onSkip:()=>{}});
  }
  postMessage(message,ports){
    if(message.type==='GET_VERSION'){
      this.versionRequests++;
      if(this.dropReplies>0){this.dropReplies--;return;}
      ports[0].postMessage({type:'PISTA_VERSION',...this.release});
    }else if(message.type==='SKIP_WAITING'){
      this.skipRequests++;this.onSkip();
    }
  }
}

// Models observable browser state, including delayed installation, a stopped
// worker's first missed reply, and an activation without controllerchange.
// It contains no training data and never intercepts the updater's functions.
function fixture({beforeReload=()=>true}={}){
  const win=new EventTarget(),doc=new EventTarget(),display=new EventTarget();
  const sw=new EventTarget(),reg=new EventTarget();
  display.matches=false;doc.visibilityState='visible';
  reg.active=new Worker(CURRENT);reg.waiting=null;reg.installing=null;sw.controller=reg.active;
  let fetches=0,updates=0,registers=0,lookups=0,reloads=0,storageReads=0;
  const remote={value:CURRENT,error:null};
  let onUpdate=()=>{};
  reg.update=async()=>{updates++;await onUpdate();return reg;};
  sw.register=async()=>{registers++;return reg;};
  sw.getRegistration=async()=>{lookups++;return reg;};
  sw.ready=Promise.resolve(reg);
  Object.assign(win,{
    document:doc,navigator:{serviceWorker:sw,onLine:true},isSecureContext:true,
    matchMedia:()=>display,MessageChannel:Channel,AbortController,setTimeout,clearTimeout,
    location:{reload(){reloads++;}},
    fetch:async()=>{
      fetches++;
      if(remote.error)throw remote.error;
      return {ok:true,json:async()=>remote.value};
    },
  });
  for(const name of ['localStorage','sessionStorage'])Object.defineProperty(win,name,{
    get(){storageReads++;throw new Error('PWA manager must delegate all training-data work.');}
  });
  const snapshots=[];
  const manager=createPwaManager({environment:win,baseURL:'https://example.test/Pista/',
    timeout:250,messageTimeout:15,retryDelay:1,beforeReload,onChange:state=>snapshots.push(state)});
  function prepare(worker,{delay=0,controllerEvent=true}={}){
    worker.onSkip=()=>{
      const activate=()=>{
        reg.waiting=null;reg.installing=null;reg.active=worker;sw.controller=worker;
        worker.state='activated';worker.dispatchEvent(new Event('statechange'));
        if(controllerEvent)sw.dispatchEvent(new Event('controllerchange'));
      };
      if(delay)setTimeout(activate,delay);else queueMicrotask(activate);
    };
    return worker;
  }
  function waiting(options={}){
    const worker=prepare(new Worker(NEXT,'installed'),options);
    worker.dropReplies=options.dropReplies||0;
    reg.waiting=worker;reg.installing=null;
    return worker;
  }
  function installing(delay=20){
    const worker=prepare(new Worker(NEXT,'installing'));
    reg.installing=worker;
    reg.dispatchEvent(new Event('updatefound'));
    setTimeout(()=>{
      reg.installing=null;reg.waiting=worker;worker.state='installed';
      worker.dispatchEvent(new Event('statechange'));
    },delay);
    return worker;
  }
  return {win,doc,sw,reg,remote,manager,snapshots,waiting,installing,
    set onUpdate(value){onUpdate=value;},
    get fetches(){return fetches;},get updates(){return updates;},
    get registrations(){return registers+lookups;},get reloads(){return reloads;},
    get storageReads(){return storageReads;}};
}

test('one Aktualisieren action discovers, installs and applies a release that was absent at startup',async t=>{
  const f=fixture();t.after(()=>f.manager.destroy());
  await f.manager.start();
  assert.equal(f.manager.getState().status,'current');
  const checks=f.updates;
  f.remote.value=NEXT;
  f.onUpdate=()=>{if(!f.reg.waiting&&f.reg.active.release.id!==NEXT.id)f.waiting();};
  assert.equal(await f.manager.applyUpdate(),true,'One explicit action must also discover the update');
  assert.ok(f.updates>checks,'A fresh registration update was requested');
  assert.equal(f.reloads,1);
  assert.equal(f.sw.controller.release.id,NEXT.id);
});

test('unavailable version metadata does not prevent registration or a verified waiting update',async t=>{
  const f=fixture();t.after(()=>f.manager.destroy());
  f.remote.error=new Error('The metadata request is temporarily unavailable');
  f.onUpdate=()=>{if(!f.reg.waiting&&f.reg.active.release.id!==NEXT.id)f.waiting();};
  await f.manager.start();
  assert.ok(f.registrations>0,'An independent registration path must still run');
  assert.ok(f.updates>0,'The service worker can install while version.json is unavailable');
  assert.equal(f.manager.getState().status,'available');
  assert.equal(await f.manager.applyUpdate(),true);
  assert.equal(f.reloads,1);
});

test('background discovery never activates or reloads and the manager never reads training storage',async t=>{
  const f=fixture();t.after(()=>f.manager.destroy());
  f.remote.value=NEXT;
  let worker;
  f.onUpdate=()=>{worker=f.reg.waiting||f.waiting();};
  await f.manager.start();
  assert.equal(f.manager.getState().status,'available');
  assert.equal(worker.skipRequests,0);
  assert.equal(f.reloads,0);
  assert.equal(f.storageReads,0);
  assert.equal(await f.manager.applyUpdate(),true);
  assert.equal(f.storageReads,0);
  assert.equal(f.reloads,1);
});

test('a click waits for an already installing worker to become ready instead of declaring the page current',async t=>{
  const f=fixture();t.after(()=>f.manager.destroy());
  await f.manager.start();
  f.remote.value=NEXT;
  const worker=f.installing();
  assert.equal(await f.manager.applyUpdate(),true);
  assert.equal(worker.state,'activated');
  assert.equal(worker.skipRequests,1);
  assert.equal(f.reloads,1);
});

test('a stopped worker that misses its first version reply is retried during the same user action',async t=>{
  const f=fixture();t.after(()=>f.manager.destroy());
  await f.manager.start();
  f.remote.value=NEXT;
  // The registration already contains a waiting worker when the page resumes;
  // there is no new updatefound event to rescue the first missed reply.
  const worker=f.waiting();
  await f.manager.checkForUpdates({manual:true});
  assert.equal(f.manager.getState().status,'available');
  const queries=worker.versionRequests;
  worker.dropReplies=1;
  assert.equal(await f.manager.applyUpdate(),true);
  assert.ok(worker.versionRequests>=queries+2,'The first missed response is not a permanent failure');
  assert.equal(worker.skipRequests,1);
  assert.equal(f.reloads,1);
});

test('verified activation still completes when the controllerchange event is missed',async t=>{
  const f=fixture();t.after(()=>f.manager.destroy());
  await f.manager.start();
  f.remote.value=NEXT;
  const worker=f.waiting({controllerEvent:false});
  await f.manager.checkForUpdates({manual:true});
  assert.equal(f.manager.getState().status,'available');
  assert.equal(await f.manager.applyUpdate(),true);
  assert.equal(f.reg.active,worker);
  assert.equal(f.sw.controller,worker);
  assert.equal(f.reloads,1,'Verification of the active/controller worker must finish the click');
});

test('repeated clicks share one discovery and activation with one backup callback and one reload',async t=>{
  let saves=0;
  const f=fixture({beforeReload:()=>{saves++;return true;}});t.after(()=>f.manager.destroy());
  await f.manager.start();
  f.remote.value=NEXT;
  const worker=f.waiting({delay:15});
  await f.manager.checkForUpdates({manual:true});
  assert.equal(f.manager.getState().status,'available');
  const first=f.manager.applyUpdate(),second=f.manager.applyUpdate();
  assert.strictEqual(first,second);
  assert.equal(await first,true);
  assert.equal(await second,true);
  assert.equal(worker.skipRequests,1);
  assert.equal(saves,1);
  assert.equal(f.reloads,1);
});

test('the automatic save guard sees the latest note before reload and a failed save blocks reload',async t=>{
  let note='Before clicking',allowSave=true;
  const saved=[];
  const f=fixture({beforeReload:()=>{saved.push(note);return allowSave;}});t.after(()=>f.manager.destroy());
  await f.manager.start();
  f.remote.value=NEXT;f.waiting({delay:15});
  await f.manager.checkForUpdates({manual:true});
  assert.equal(f.manager.getState().status,'available');
  const applying=f.manager.applyUpdate();
  setTimeout(()=>{note='Latest note from another open tab: 💪';},5);
  assert.equal(await applying,true);
  assert.deepEqual(saved,[note]);
  assert.equal(f.reloads,1);

  const blocked=fixture({beforeReload:()=>allowSave});t.after(()=>blocked.manager.destroy());
  await blocked.manager.start();blocked.remote.value=NEXT;blocked.waiting();
  await blocked.manager.checkForUpdates({manual:true});
  allowSave=false;
  assert.equal(await blocked.manager.applyUpdate(),false);
  assert.equal(blocked.reloads,0,'Never refresh away from unsaved training data');
  allowSave=true;
  assert.equal(await blocked.manager.applyUpdate(),true,'The same action can retry after saving recovers');
  assert.equal(blocked.reloads,1);
});

test('an already validated cached update can be applied offline without requiring a new metadata response',async t=>{
  const f=fixture();t.after(()=>f.manager.destroy());
  await f.manager.start();
  f.remote.value=NEXT;const worker=f.waiting();
  await f.manager.checkForUpdates({manual:true});
  assert.equal(f.manager.getState().status,'available');
  const requests=f.fetches;
  f.win.navigator.onLine=false;f.remote.error=new Error('Offline');
  assert.equal(await f.manager.applyUpdate(),true);
  assert.equal(worker.skipRequests,1);
  assert.equal(f.fetches,requests,'The fully installed update needs no network round trip');
  assert.equal(f.reloads,1);
});

test('a transient deployment mismatch is retried within the same click and never reloads the old release',async t=>{
  const f=fixture();t.after(()=>f.manager.destroy());
  await f.manager.start();
  f.remote.value=NEXT;let attempts=0;
  f.onUpdate=()=>{
    attempts++;
    // The metadata has reached the edge before its complete app shell.
    if(attempts>=2&&!f.reg.waiting&&f.reg.active.release.id!==NEXT.id)f.waiting();
  };
  assert.equal(await f.manager.applyUpdate(),true);
  assert.ok(attempts>=2,'Retry the transient mismatch rather than asking for a second click');
  assert.equal(f.sw.controller.release.id,NEXT.id);
  assert.equal(f.reloads,1);
});
