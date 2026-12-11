import test from 'node:test';
import assert from 'node:assert/strict';
import {createPwaManager,APP_VERSION,APP_RELEASE_ID} from '../pwa.js';

const CURRENT={version:APP_VERSION,id:APP_RELEASE_ID};
class Channel {
  constructor(){
    this.port1={onmessage:null,closed:false,close(){this.closed=true;}};
    this.port2={close(){},postMessage:data=>queueMicrotask(()=>{
      if(!this.port1.closed)this.port1.onmessage?.({data});
    })};
  }
}

test('a current UI served by the legacy network-first worker still activates a waiting worker with the same release ID',async t=>{
  const win=new EventTarget(),doc=new EventTarget(),sw=new EventTarget(),reg=new EventTarget();
  doc.visibilityState='visible';
  const legacy=new EventTarget(),waiting=new EventTarget();
  legacy.state='activated';
  // The actual v3.1 worker has no GET_VERSION response protocol. Its network-
  // first strategy can nevertheless serve HTML/JS from the current release.
  legacy.postMessage=()=>{};
  waiting.state='installed';
  reg.active=legacy;reg.waiting=waiting;reg.installing=null;sw.controller=legacy;
  let skips=0,reloads=0,snapshots=0;
  waiting.postMessage=(message,ports)=>{
    if(message.type==='GET_VERSION')ports[0].postMessage({type:'PISTA_VERSION',...CURRENT});
    if(message.type==='SKIP_WAITING'){
      skips++;
      queueMicrotask(()=>{
        reg.waiting=null;reg.active=waiting;waiting.state='activated';sw.controller=waiting;
        waiting.dispatchEvent(new Event('statechange'));
        sw.dispatchEvent(new Event('controllerchange'));
      });
    }
  };
  reg.update=async()=>reg;sw.register=async()=>reg;sw.getRegistration=async()=>reg;
  Object.assign(win,{
    document:doc,navigator:{serviceWorker:sw,onLine:true},isSecureContext:true,
    MessageChannel:Channel,AbortController,setTimeout,clearTimeout,
    matchMedia:()=>({matches:false}),
    fetch:async()=>({ok:true,json:async()=>CURRENT}),
    location:{reload(){reloads++;}},
  });
  const manager=createPwaManager({environment:win,baseURL:'https://example.test/Pista/',
    timeout:250,messageTimeout:15,retryDelay:1,beforeReload:()=>{snapshots++;return true;}});
  t.after(()=>manager.destroy());

  await manager.start();
  assert.equal(manager.getState().status,'available','Same app ID does not mean the legacy controller has been replaced');
  assert.equal(manager.getState().reloadReady,false);
  assert.equal(sw.controller,legacy);
  assert.equal(skips,0,'Background discovery must not activate the waiting worker');
  assert.equal(reloads,0);

  assert.equal(await manager.applyUpdate(),true);
  assert.equal(skips,1);
  assert.equal(reg.waiting,null);
  assert.equal(reg.active,waiting);
  assert.equal(sw.controller,waiting);
  assert.equal(snapshots,1);
  assert.equal(reloads,1);
});
