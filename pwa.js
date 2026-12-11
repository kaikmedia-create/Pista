// Install/update lifecycle. This module never reads or changes training storage.
import './version.js';
const RELEASE=globalThis.PISTA_RELEASE;
export const APP_VERSION=RELEASE.version;
export const APP_RELEASE_ID=RELEASE.id;
const BASE=new URL('./',import.meta.url).href;
const MESSAGES={
  idle:'Updates werden automatisch geprüft.',
  checking:'Suche nach Updates …',
  current:'Die Web-App ist aktuell.',
  available:'Ein Update ist bereit. Haken und Notizen bleiben erhalten.',
  offline:'Du bist offline. Verbinde dich mit dem Internet, um nach Updates zu suchen.',
  error:'Das Update konnte nicht geladen werden. Bitte später erneut versuchen.',
  updating:'Update wird übernommen …',
  unsupported:'Dieser Browser unterstützt keine App-Updates. Öffne die Webseite erneut, um den neuesten Stand zu laden.',
};

export function createPwaManager({onChange=()=>{},beforeReload=()=>true,environment=globalThis,baseURL=BASE,checkInterval=5*60*1000,timeout=20000,messageTimeout=2500,retryDelay=500}={}){
  const win=environment,doc=win.document,nav=win.navigator||{},sw=nav.serviceWorker;
  const supported=Boolean(sw&&win.isSecureContext!==false);
  const display=win.matchMedia?.('(display-mode: standalone)');
  const later=win.setTimeout?.bind(win)||setTimeout,cancel=win.clearTimeout?.bind(win)||clearTimeout;
  let installed=Boolean(nav.standalone||display?.matches),promptEvent=null;
  let registration=null,registering=null,checking=null,applying=null,started=false,lastCheck=0;
  let lastRelease=null,activeRelease=null;
  const watched=new WeakSet(),listeners=[];
  let state={status:supported?'idle':'unsupported',message:MESSAGES[supported?'idle':'unsupported'],version:APP_VERSION,updateVersion:'',installed,canInstall:false,reloadReady:false,applying:false};
  const getState=()=>({...state});
  function emit(patch={}){
    state={...state,...patch,installed,canInstall:!installed&&Boolean(promptEvent)};
    onChange(getState());
    return getState();
  }
  function status(value,patch={}){return emit({status:value,message:MESSAGES[value],...patch});}
  function listen(target,name,callback){
    target?.addEventListener?.(name,callback);
    listeners.push(()=>target?.removeEventListener?.(name,callback));
  }
  function timed(promise,ms=timeout){
    let timer;
    return Promise.race([promise,new Promise((_,reject)=>{timer=later(()=>reject(new Error('timeout')),ms);})]).finally(()=>cancel(timer));
  }
  const delay=ms=>new Promise(resolve=>later(resolve,ms));
  async function waitForCondition(probe){
    let stopped=false;
    try{
      await timed((async()=>{
        while(!stopped){
          if(await probe())return;
          await delay(Math.min(retryDelay,100));
        }
      })());
    }finally{stopped=true;}
  }
  function validVersion(value){return value&&/^[a-f0-9]{64}$/.test(value.id)&&typeof value.version==='string'&&value.version.length<=80;}
  function isOlderRelease(value){
    const parts=version=>/^(\d+)\.(\d+)\.(\d+)/.exec(version)?.slice(1).map(Number);
    const current=parts(APP_VERSION),other=parts(value.version);
    if(!current||!other)return true;
    for(let i=0;i<3;i++){if(current[i]!==other[i])return other[i]<current[i];}
    return false;
  }
  function readWorkerVersion(worker){
    if(!worker||!win.MessageChannel)return Promise.resolve(null);
    return new Promise(resolve=>{
      const channel=new win.MessageChannel();
      let timer,finished=false;
      const finish=value=>{if(finished)return;finished=true;cancel(timer);channel.port1.close();channel.port2.close();resolve(value);};
      timer=later(()=>finish(null),messageTimeout);
      channel.port1.onmessage=event=>finish(event.data?.type==='PISTA_VERSION'&&validVersion(event.data)?event.data:null);
      try{worker.postMessage({type:'GET_VERSION'},[channel.port2]);}catch{finish(null);}
    });
  }
  async function workerVersion(worker){
    // A mobile browser may have suspended the worker. A missing first reply
    // must not hide an otherwise fully installed update.
    const first=await readWorkerVersion(worker);
    return first||await readWorkerVersion(worker);
  }
  async function announceWaiting(worker){
    const version=await workerVersion(worker);
    if(!registration?.active||registration.waiting!==worker||!version||isOlderRelease(version)||state.applying)return;
    if(lastRelease&&version.id!==lastRelease.id)return;
    status('available',{updateVersion:version.version,reloadReady:false});
  }
  function watch(worker){
    if(!worker||watched.has(worker))return;
    watched.add(worker);
    worker.addEventListener('statechange',()=>{
      if(worker.state==='installed'&&registration?.waiting===worker)void announceWaiting(worker);
    });
    if(worker.state==='installed'&&registration?.waiting===worker)void announceWaiting(worker);
  }
  async function ensureRegistration(){
    if(registration)return registration;
    if(registering)return registering;
    registering=timed((async()=>{
      // An already downloaded update also works without a fresh connection.
      if(nav.onLine===false&&sw.getRegistration){
        const existing=await sw.getRegistration(baseURL);
        if(existing)return existing;
      }
      return sw.register(new URL('sw.js',baseURL).href,{scope:baseURL,updateViaCache:'none'});
    })()).then(reg=>{
      registration=reg;
      listen(reg,'updatefound',()=>watch(reg.installing));
      watch(reg.installing);watch(reg.waiting);
      return reg;
    }).finally(()=>{registering=null;});
    return registering;
  }
  function finishInstalling(worker){
    if(!worker||['installed','activated'].includes(worker.state))return Promise.resolve();
    if(worker.state==='redundant')return Promise.reject(new Error('install-failed'));
    return timed(new Promise((resolve,reject)=>{
      const changed=()=>{
        if(['installed','activated','redundant'].includes(worker.state)){
          worker.removeEventListener('statechange',changed);
          if(worker.state==='redundant')reject(new Error('install-failed'));else resolve();
        }
      };
      worker.addEventListener('statechange',changed);changed();
    }));
  }
  function finishActivation(worker){
    if(!worker)return Promise.resolve();
    return waitForCondition(()=>{
      if(worker.state==='redundant')throw new Error('install-failed');
      return worker.state==='activated'||worker===sw.controller;
    });
  }
  async function latestRelease(){
    const url=new URL('version.json',baseURL);url.searchParams.set('check',String(Date.now()));
    const controller=win.AbortController?new win.AbortController():null;
    const timer=controller?later(()=>controller.abort(),timeout):null;
    try{
      const response=await timed(win.fetch(url.href,{cache:'no-store',credentials:'same-origin',...(controller?{signal:controller.signal}:{})}));
      if(!response.ok)throw new Error('version-unavailable');
      const value=await timed(response.json());
      if(!validVersion(value))throw new Error('invalid-version');
      return value;
    }finally{if(timer!==null)cancel(timer);}
  }
  async function candidate(reg){
    const installing=reg.installing;
    await finishInstalling(installing);
    // statechange can arrive before registration.waiting is observable. Wait
    // for the registration transition instead of reporting the old worker.
    if(installing?.state==='installed'&&reg.waiting!==installing&&reg.active!==installing){
      await waitForCondition(()=>{
        if(installing.state==='redundant')throw new Error('install-failed');
        return reg.waiting===installing||reg.active===installing;
      });
    }
    const waiting=reg.waiting;
    if(waiting)return {worker:waiting,waiting:true,version:await workerVersion(waiting)};
    const active=reg.active||sw.controller;
    // clients.claim() can make this worker the controller before activate's
    // cache cleanup finishes (notably with multiple WebKit tabs). Its exact
    // version reply below is sufficient; do not wait on unrelated cleanup.
    if(active?.state==='activating'&&active!==sw.controller)await finishActivation(active);
    return {worker:active,waiting:false,version:await workerVersion(active)};
  }
  function failed(error){
    if(nav.onLine===false)return status('offline');
    return status('error',{message:error?.message==='release-mismatch'?'Das Update wird noch bereitgestellt. Bitte gleich noch einmal prüfen.':MESSAGES.error});
  }
  async function performCheck(){
    if(!supported)return status('unsupported');
    status('checking');lastCheck=Date.now();
    let failure;
    for(let attempt=0;attempt<2;attempt++){
      try{
        // Discovery cannot depend on the status file being reachable. The
        // worker independently verifies every app file before it can wait.
        const [remote,registered]=await Promise.allSettled([
          nav.onLine===false?Promise.reject(new Error('offline')):latestRelease(),
          ensureRegistration(),
        ]);
        lastRelease=remote.status==='fulfilled'?remote.value:null;
        if(registered.status==='rejected')throw registered.reason;
        const reg=registered.value;
        let updateError=null;
        if(nav.onLine!==false){try{await timed(reg.update());}catch(error){updateError=error;}}
        const found=await candidate(reg),current=found.version;
        if(!current)throw updateError||new Error('worker-unavailable');
        if(isOlderRelease(current))throw new Error('release-mismatch');
        if(lastRelease&&current.id!==lastRelease.id)throw new Error('release-mismatch');
        // A legacy network-first worker can already serve the new page while
        // its verified replacement is still waiting. Finish that cache upgrade.
        if(found.waiting||current.id!==APP_RELEASE_ID){
          if(!found.waiting)activeRelease=current;
          return status('available',{updateVersion:current.version,reloadReady:!found.waiting});
        }
        if(!lastRelease)throw remote.reason||updateError||new Error('version-unavailable');
        activeRelease=current;
        return status('current',{updateVersion:'',reloadReady:false});
      }catch(error){
        failure=error;
        if(nav.onLine===false)break;
        if(attempt===0)await delay(retryDelay);
      }
    }
    return failed(failure);
  }
  function checkForUpdates({manual=false,force=false}={}){
    if(applying)return applying.then(()=>getState());
    if(checking)return checking;
    if(!manual&&!force&&lastCheck&&Date.now()-lastCheck<checkInterval&&!['offline','error'].includes(state.status))return Promise.resolve(getState());
    checking=performCheck().finally(()=>{checking=null;});
    return checking;
  }
  async function reload(){
    // The app owns persistence. Check its most recent state immediately before
    // navigating, including edits made while the update was downloading.
    if(await timed(Promise.resolve().then(beforeReload))===false){
      status('error',{message:'Dein aktueller Stand konnte nicht sicher gespeichert werden. Das Update wartet.'});
      return false;
    }
    win.location.reload();
    return true;
  }
  async function changedController(){
    const current=await workerVersion(sw.controller);
    if(!current||isOlderRelease(current))return;
    activeRelease=current;
    if(state.applying)return;
    // Another tab may have applied an update. Never reload an open workout or
    // note editor without an explicit click in this tab.
    if(current.id!==APP_RELEASE_ID)status('available',{updateVersion:current.version,reloadReady:true});
    else if(!checking&&state.status!=='offline')status('current',{updateVersion:'',reloadReady:false});
  }
  async function performApply(){
    if(!supported){status('unsupported');return false;}
    try{
      const reg=await ensureRegistration();
      // A single click also discovers/downloads an update; it does not require
      // the separate background check to have completed successfully first.
      if(state.status!=='available'){
        const checked=await performCheck();
        if(checked.status!=='available')return false;
      }
      let found=await candidate(reg);
      // Another tab or a newer deployment can replace the waiting worker
      // between the check and this click. Reconcile once in the same action.
      if(!found.version||isOlderRelease(found.version)||(lastRelease&&found.version.id!==lastRelease.id)){
        if((await performCheck()).status!=='available')return false;
        found=await candidate(reg);
      }
      const ready=found.version;
      if(!ready||isOlderRelease(ready)||(lastRelease&&ready.id!==lastRelease.id))throw new Error('release-mismatch');
      if(!found.waiting&&ready.id===APP_RELEASE_ID){status('current',{updateVersion:'',reloadReady:false});return false;}
      status('updating',{updateVersion:ready.version});
      if(found.waiting)found.worker.postMessage({type:'SKIP_WAITING'});
      // Do not rely solely on controllerchange or its first message. The same
      // verification also handles another tab activating while this tab waits
      // for clients.claim(): never reload back into the previous controller.
      // Observe ownership before messaging; new work on the retiring worker
      // can interfere with the browser finishing its handoff.
      await waitForCondition(async()=>{
        if(found.worker.state==='redundant')throw new Error('install-failed');
        const active=sw.controller||reg.active;
        if(active===found.worker&&(active.state==='activated'||active===sw.controller)){
          const version=await workerVersion(active);
          if(version?.id===ready.id){activeRelease=version;return true;}
        }
        return false;
      });
      return await reload();
    }catch(error){failed(error);return false;}
  }
  function applyUpdate(){
    if(applying)return applying;
    emit({applying:true});
    applying=(checking?checking.then(performApply):performApply()).finally(()=>{applying=null;emit({applying:false});});
    return applying;
  }
  async function install(){
    if(installed)return 'accepted';
    if(!promptEvent)return 'unavailable';
    const event=promptEvent;promptEvent=null;emit();
    try{
      const result=await event.prompt(),choice=event.userChoice?await event.userChoice:result;
      return choice?.outcome==='accepted'?'accepted':'dismissed';
    }catch{return 'unavailable';}
  }
  function start(){
    if(started)return checking||Promise.resolve(getState());
    started=true;
    listen(win,'beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;emit();});
    listen(win,'appinstalled',()=>{installed=true;promptEvent=null;emit();});
    const displayChanged=()=>{installed=Boolean(nav.standalone||display?.matches);emit();};
    if(display?.addEventListener)listen(display,'change',displayChanged);
    else if(display?.addListener){display.addListener(displayChanged);listeners.push(()=>display.removeListener(displayChanged));}
    listen(win,'online',()=>{void checkForUpdates({force:true});});
    listen(win,'offline',()=>{if(state.status!=='updating')status('offline');});
    listen(doc,'visibilitychange',()=>{if(doc.visibilityState==='visible')void checkForUpdates();});
    listen(win,'pageshow',event=>{if(event.persisted)void checkForUpdates();});
    if(supported)listen(sw,'controllerchange',()=>{void changedController();});
    emit();
    return checkForUpdates();
  }
  function destroy(){for(const remove of listeners)remove();}
  return {getState,start,checkForUpdates,applyUpdate,install,destroy};
}
