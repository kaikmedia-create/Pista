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

// Models an old worker that cannot finish relinquishing control if an update
// poll starts new work on it. It does not claim to emulate Chromium internals.
function fixture({alreadyActive=false,replyAfterClaim=NEXT,allowSave=true}={}){
  const win=new EventTarget(),doc=new EventTarget(),sw=new EventTarget(),reg=new EventTarget();
  const old=new EventTarget(),target=new EventTarget();
  old.state='activated';target.state=alreadyActive?'activated':'installed';
  let handoff=false,oldRequestsDuringHandoff=0,targetRequestsAfterClaim=0;
  let saves=0,reloads=0,skips=0,claimTimer;
  old.postMessage=(message,ports)=>{
    if(message.type==='GET_VERSION'){
      if(handoff)oldRequestsDuringHandoff++;
      ports[0].postMessage({type:'PISTA_VERSION',...CURRENT});
    }
  };
  const beginHandoff=()=>{
    if(handoff)return;
    handoff=true;
    claimTimer=setTimeout(()=>{
      if(oldRequestsDuringHandoff)return;
      reg.waiting=null;reg.active=target;sw.controller=target;
      // Cache cleanup is still running; neither lifecycle event is emitted.
      target.state='activating';
    },10);
  };
  target.postMessage=(message,ports)=>{
    if(message.type==='GET_VERSION'){
      if(sw.controller===target)targetRequestsAfterClaim++;
      const release=sw.controller===target?replyAfterClaim:NEXT;
      ports[0].postMessage({type:'PISTA_VERSION',...release});
    }else if(message.type==='SKIP_WAITING'){
      skips++;beginHandoff();
    }
  };
  reg.active=alreadyActive?target:old;reg.waiting=alreadyActive?null:target;
  reg.installing=null;sw.controller=old;
  reg.update=async()=>reg;sw.register=async()=>reg;
  doc.visibilityState='visible';
  Object.assign(win,{
    document:doc,navigator:{serviceWorker:sw,onLine:true},isSecureContext:true,
    MessageChannel:Channel,AbortController,setTimeout,clearTimeout,
    matchMedia:()=>({matches:false}),fetch:async()=>({ok:true,json:async()=>NEXT}),
    location:{reload(){reloads++;}},
  });
  const manager=createPwaManager({environment:win,baseURL:'https://example.test/Pista/',
    timeout:80,messageTimeout:10,retryDelay:1,
    beforeReload:()=>{saves++;return allowSave;},
    onChange:state=>{if(alreadyActive&&state.status==='updating')beginHandoff();},
  });
  return {manager,old,target,sw,reg,
    destroy(){clearTimeout(claimTimer);manager.destroy();},
    get oldRequestsDuringHandoff(){return oldRequestsDuringHandoff;},
    get targetRequestsAfterClaim(){return targetRequestsAfterClaim;},
    get saves(){return saves;},get reloads(){return reloads;},get skips(){return skips;}};
}

test('activation waits without waking the previous controller, then verifies the claimed worker',async t=>{
  const f=fixture();t.after(()=>f.destroy());
  assert.equal((await f.manager.start()).status,'available');
  assert.equal(f.skips,0,'Discovery alone must not start a handoff');
  assert.equal(await f.manager.applyUpdate(),true);
  assert.equal(f.oldRequestsDuringHandoff,0,'The retiring worker must receive no activation-poll messages');
  assert.ok(f.targetRequestsAfterClaim>0,'Identity alone must not replace the exact release response');
  assert.equal(f.sw.controller,f.target);
  assert.equal(f.target.state,'activating','An unfinished cache cleanup does not prevent verified ownership');
  assert.equal(f.skips,1);assert.equal(f.saves,1);assert.equal(f.reloads,1);
});

test('an already active replacement also waits for controller ownership without polling the retiring worker',async t=>{
  const f=fixture({alreadyActive:true});t.after(()=>f.destroy());
  assert.equal((await f.manager.start()).status,'available');
  assert.equal(await f.manager.applyUpdate(),true);
  assert.equal(f.oldRequestsDuringHandoff,0);
  assert.ok(f.targetRequestsAfterClaim>0);
  assert.equal(f.skips,0,'Another tab has already activated this worker');
  assert.equal(f.saves,1);assert.equal(f.reloads,1);
});

test('handoff still blocks reload when the claimed worker returns a different release',async t=>{
  const f=fixture({replyAfterClaim:CURRENT});t.after(()=>f.destroy());
  await f.manager.start();
  assert.equal(await f.manager.applyUpdate(),false);
  assert.equal(f.oldRequestsDuringHandoff,0);
  assert.ok(f.targetRequestsAfterClaim>0);
  assert.equal(f.manager.getState().status,'error');
  assert.equal(f.saves,0);assert.equal(f.reloads,0);
});

test('successful handoff retains the final save veto before navigating',async t=>{
  const f=fixture({allowSave:false});t.after(()=>f.destroy());
  await f.manager.start();
  assert.equal(await f.manager.applyUpdate(),false);
  assert.equal(f.oldRequestsDuringHandoff,0);
  assert.ok(f.targetRequestsAfterClaim>0);
  assert.equal(f.saves,1);assert.equal(f.reloads,0);
  assert.match(f.manager.getState().message,/nicht sicher gespeichert/);
});
