import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TRAINING_PLAN,PLAN_REVISION,updateClientPlanState} from '../training-plan.js';
import {normalizePlan,normalizeState,parseImport,setDone,stats,STORAGE_KEY,BACKUP_KEY} from '../core.js';
import {buildIntervalsEvent,canSyncRunningWorkout} from '../intervals-sync.js';

// This independent fixture was captured from published 3.8.1 / 64b24bc.
// It must never be regenerated from the code being tested.
const previous=JSON.parse(readFileSync(new URL('./fixtures/plan-v381.json',import.meta.url),'utf8'));
const older=Object.fromEntries(['35','37'].map(v=>[v,JSON.parse(readFileSync(new URL(`./fixtures/plan-v${v}.json`,import.meta.url),'utf8'))]));
const current=normalizePlan(TRAINING_PLAN);
const doses=new Map([
  ['tpab-2026-12-19-b',{date:'2026-12-19',reps:4,total:3460}],
  ['tpab-2027-01-02-b',{date:'2027-01-02',reps:5,total:3700}],
  ['tpab-2027-01-16-b',{date:'2027-01-16',reps:6,total:3940}],
]);
const currentById=new Map(current.workouts.map(w=>[w.id,w]));
const previousById=new Map(previous.workouts.map(w=>[w.id,w]));
const stateFor=plan=>normalizeState({version:1,plan:structuredClone(plan||previous),progress:{},updatedAt:'2026-12-11T12:34:56.000Z'});
const find=(state,id)=>state.plan.workouts.find(w=>w.id===id);
const step=(w,id)=>w.steps.find(s=>s.id===id);
const textOf=w=>[w.title,w.description,w.instructions,w.focus,w.weekGoal,...w.steps.map(s=>s.title+' '+s.details)].join('\n');
const km=meters=>(meters/1000).toFixed(2).replace('.',',');

test('3.8.2 / 01 — three distance hill sessions prescribe 1500m + 4/5/6 × (40m + 200m) + 1000m',()=>{
  assert.equal(PLAN_REVISION,6);
  assert.equal(previous.revision,5,'The previous-plan fixture must remain the real published revision');
  assert.deepEqual(current.workouts.filter(w=>/^Berganläufe/.test(step(w,'run')?.title||'')).map(w=>w.id),[...doses.keys()]);
  for(const [id,{reps,total}] of doses){
    const w=currentById.get(id),run=step(w,'run');
    assert.equal(w.runKind,'interval');
    assert.equal(Math.round(w.runDistanceKm*1000),total);
    assert.equal(total,1500+reps*(40+200)+1000);
    assert.match(step(w,'run-warmup').title,/1,50?\s*km/);
    assert.match(step(w,'run-cooldown').title,/1(?:,0{1,2})?\s*km/);
    assert.match(run.title,new RegExp(`${reps}\\s*×\\s*(?:0,04\\s*km|40\\s*m)`));
    assert.match(run.details,/(?:0,2(?:0)?\s*km|200\s*m).*gehen/i);
    assert.match(run.details,/auch nach dem letzten Anlauf/);
    assert.match(textOf(w),/inklusive|einschließlich|inkl\./i);
    assert.ok(w.durationLabel.includes(km(total))||w.durationLabel.includes(String(total/1000).replace('.',',')),id+': exact total in summary');
    assert.doesNotMatch(textOf(w),/8[-\s]*(?:Sek\.|Sekunden|s\b)/);
    assert.doesNotMatch(textOf(w),/(?:12|10)\s*Min\.\s*(?:einlaufen|auslaufen)/i);
    assert.match(w.instructions,/Tageslicht/);
    assert.match(w.instructions,/Glätte/);
  }
});

test('3.8.2 / 02 — stable workout/block IDs, calendar windows and strength work survive the unit change',()=>{
  assert.equal(current.workouts.length,91);
  assert.deepEqual(current.workouts.map(w=>w.id),previous.workouts.map(w=>w.id));
  for(const w of current.workouts){
    const old=previousById.get(w.id);
    for(const key of ['date','startTime','endTime','durationMinutes','sessionCode','type','optional','runKind','weekNumber'])assert.deepEqual(w[key],old[key],w.id+': '+key);
    assert.deepEqual(w.steps.map(s=>s.id),old.steps.map(s=>s.id),w.id+': block IDs');
    if(doses.has(w.id)){
      assert.equal(w.durationMinutes,95);
      assert.deepEqual(w.steps.filter(s=>!['run','run-warmup','run-cooldown'].includes(s.id)),old.steps.filter(s=>!['run','run-warmup','run-cooldown'].includes(s.id)));
    }else{
      // Canonical weekly goals can change; the actual non-hill work cannot.
      const {weekGoal:oldGoal,...oldWork}=old,{weekGoal:newGoal,...newWork}=w;
      assert.deepEqual(newWork,oldWork,w.id);
    }
  }
});

test('3.8.2 / 03 — revision 5 migrates only its three unchanged open hills without touching input or progress',()=>{
  const state=stateFor(),id='tpab-2026-12-19-b';
  state.progress[id]={done:false,steps:{run:true,row:true,pushups:false},note:'Offen mit Teilfortschritt.\nÄ, ß, 東京 und 🏃',completedAt:null};
  const before=JSON.stringify(state),next=updateClientPlanState(state,'2026-12-11');
  assert.equal(JSON.stringify(state),before);
  assert.equal(next.plan.revision,6);
  assert.deepEqual(next.progress,state.progress);
  assert.equal(next.updatedAt,state.updatedAt);
  for(const w of state.plan.workouts)assert.deepEqual(find(next,w.id),doses.has(w.id)?currentById.get(w.id):w,w.id);
  assert.strictEqual(updateClientPlanState(next,'2026-12-12'),next);
  assert.equal(STORAGE_KEY,'pista.state.v1');
  assert.equal(BACKUP_KEY,'pista.previous.v1');
});

test('3.8.2 / 04 — completed historical and future workouts retain their exact prescription and completion record',()=>{
  const state=stateFor(),ids=['tpab-2026-12-10-s','tpab-2026-12-11-rest','tpab-2026-12-19-b','tpab-2027-01-16-b'];
  for(const id of ids){
    setDone(state,id,true,'2026-12-11T12:35:00.000Z');
    state.progress[id].note='Bereits erledigt: nicht umschreiben.\n💪';
    for(const s of find(state,id).steps)state.progress[id].steps[s.id]=true;
  }
  const next=updateClientPlanState(state,'2026-12-11');
  for(const id of ids){assert.deepEqual(find(next,id),find(state,id));assert.deepEqual(next.progress[id],state.progress[id]);}
  assert.deepEqual(stats(next),stats(state));
  assert.deepEqual(find(next,'tpab-2027-01-02-b'),currentById.get('tpab-2027-01-02-b'));
});

test('3.8.2 / 05 — personal prescriptions, moves, deletions, additions and plan metadata are protected',()=>{
  const state=stateFor(),edited=find(state,'tpab-2026-12-19-b'),moved=find(state,'tpab-2027-01-02-b');
  edited.steps.find(s=>s.id==='run').details='Meine persönlich vereinbarte Belastung.';
  moved.date='2027-01-03';moved.startTime='11:00';moved.endTime='12:35';
  state.plan.workouts=state.plan.workouts.filter(w=>w.id!=='tpab-2027-01-16-b');
  const extra={...structuredClone(edited),id:'my-own-hill-session',date:'2027-01-17',title:'Eigener Termin'};
  state.plan.workouts.push(extra);
  Object.assign(state.plan,{title:'Mein Plan',description:'Meine Absprache',targetDate:'2027-07-17',targetLabel:'Mein Termin',goalSummary:'Mein Ziel'});
  state.progress[moved.id]={done:false,steps:{row:true},note:'Bewusst verschoben.',completedAt:null};
  const next=updateClientPlanState(state,'2026-12-11');
  assert.deepEqual(next.plan.workouts,state.plan.workouts);
  assert.deepEqual(next.progress,state.progress);
  for(const key of ['id','title','description','targetDate','targetLabel','goalSummary'])assert.equal(next.plan[key],state.plan[key]);
  assert.equal(find(next,'tpab-2027-01-16-b'),undefined);
  assert.equal(next.plan.workouts.some(w=>w.date==='2027-01-02'),false);
});

test('3.8.2 / 06 — late installation preserves past open hills and invalid dates cannot move the release boundary backwards',()=>{
  for(const cutoff of ['2026-12-19','2026-12-20','2027-01-02','2027-01-03','2027-01-17','2027-02-01']){
    const state=stateFor(),next=updateClientPlanState(state,cutoff);
    for(const w of state.plan.workouts)assert.deepEqual(find(next,w.id),doses.has(w.id)&&w.date>=cutoff?currentById.get(w.id):w,cutoff+' '+w.id);
    assert.equal(next.plan.revision,6);
  }
  for(const cutoff of [undefined,null,'not-a-date','2026-13-40','2026-11-01']){
    const state=stateFor(),next=updateClientPlanState(state,cutoff);
    for(const w of state.plan.workouts)assert.deepEqual(find(next,w.id),doses.has(w.id)?currentById.get(w.id):w,String(cutoff)+' '+w.id);
  }
});

test('3.8.2 / 07 — skipped revisions still upgrade while mixed revision-5 history is not reinterpreted',()=>{
  for(const version of ['35','37']){
    const state=stateFor(older[version]),next=updateClientPlanState(state,'2026-12-11');
    assert.equal(next.plan.revision,6);
    for(const w of state.plan.workouts)assert.deepEqual(find(next,w.id),w.date<'2026-12-11'?w:currentById.get(w.id),version+' '+w.id);
    assert.deepEqual(next.progress,state.progress);
  }
  const mixed=stateFor(),old=normalizePlan(older['37']),preservedId='tpab-2026-12-19-b';
  mixed.plan.workouts[mixed.plan.workouts.findIndex(w=>w.id===preservedId)]=structuredClone(old.workouts.find(w=>w.id===preservedId));
  const next=updateClientPlanState(mixed,'2026-12-11');
  assert.deepEqual(find(next,preservedId),find(mixed,preservedId),'An entry protected by revision 5 must not become a fresh hill replacement');
  for(const id of ['tpab-2027-01-02-b','tpab-2027-01-16-b'])assert.deepEqual(find(next,id),currentById.get(id));
});

test('3.8.2 / 08 — schema-v1 backup roundtrips preserve distance, every legacy flag, notes and timestamps',()=>{
  const state=stateFor(),id='tpab-2027-01-02-b';
  state.progress[id]={done:false,steps:Object.fromEntries(find(state,id).steps.map(s=>[s.id,['row','run','knee-march'].includes(s.id)])),note:'Teilfortschritt vor der Umstellung.\nÖ und 🏃',completedAt:null};
  setDone(state,'tpab-2026-12-10-s',true,'2026-12-11T12:35:00.000Z');
  const next=updateClientPlanState(state,'2026-12-11');
  const restored=parseImport(JSON.stringify({kind:'pista-backup',schemaVersion:1,state:next})).state;
  assert.equal(restored.version,1);assert.equal(restored.plan.schemaVersion,1);assert.equal(restored.plan.revision,6);
  assert.deepEqual(restored.progress,normalizeState(next).progress);
  assert.deepEqual(restored.plan,next.plan);
  assert.equal(restored.updatedAt,next.updatedAt);
  assert.strictEqual(updateClientPlanState(restored),restored);
});

test('3.8.2 / 09 — foreign/newer plans pass through and one client cannot mutate later migrations',()=>{
  for(const revision of [6,7]){
    const state=stateFor();state.plan.revision=revision;
    state.plan.workouts=state.plan.workouts.filter(w=>w.id!=='tpab-2026-12-19-b');
    assert.strictEqual(updateClientPlanState(state),state);
  }
  const foreign=stateFor();foreign.plan.id='a-different-plan';
  assert.strictEqual(updateClientPlanState(foreign),foreign);
  const first=updateClientPlanState(stateFor()),id='tpab-2026-12-19-b';
  find(first,id).steps[0].details='Only changed in client one';
  const second=updateClientPlanState(stateFor());
  assert.deepEqual(find(second,id),currentById.get(id));
  assert.deepEqual(normalizePlan(TRAINING_PLAN).workouts.find(w=>w.id===id),currentById.get(id));
});

test('3.8.2 / 10 — distance exports agree exactly with the plan and update the same remote workout IDs',()=>{
  const distance=line=>{
    const match=/(\d+(?:\.\d+)?)\s*(km|mtr)(?=\s+intensity=)/.exec(line);
    assert.ok(match,'A distance-based export must give a distance for '+line);
    return Math.round(Number(match[1])*(match[2]==='km'?1000:1));
  };
  for(const [id,{reps,total}] of doses){
    const w=currentById.get(id),event=buildIntervalsEvent(w,current.id),oldEvent=buildIntervalsEvent(previousById.get(id),previous.id);
    assert.ok(canSyncRunningWorkout(w));
    assert.equal(event.external_id,oldEvent.external_id);
    assert.equal(event.start_date_local,w.date+'T00:00:00');
    const lines=event.description.split('\n').filter(line=>line.startsWith('- '));
    assert.deepEqual(lines.filter(line=>line.endsWith('intensity=active')).map(distance),Array(reps).fill(40));
    assert.deepEqual(lines.filter(line=>line.endsWith('intensity=recovery')).map(distance),Array(reps).fill(200));
    assert.deepEqual(lines.filter(line=>line.endsWith('intensity=warmup')).map(distance),[1500]);
    assert.deepEqual(lines.filter(line=>line.endsWith('intensity=cooldown')).map(distance),[1000]);
    assert.equal(lines.map(distance).reduce((a,b)=>a+b,0),total);
    assert.match(oldEvent.description,/8s intensity=active/,'Protected legacy timed hills remain exportable');
    const invalid=structuredClone(w);invalid.runDistanceKm+=0.01;
    assert.throws(()=>buildIntervalsEvent(invalid,current.id),/Distanz|widersprechen|überein|zuverlässig/i);
  }
});
