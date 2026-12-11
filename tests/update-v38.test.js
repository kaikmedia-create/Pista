import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TRAINING_PLAN,PLAN_REVISION,exerciseHelpFor,updateClientPlanState} from '../training-plan.js';
import {normalizePlan,normalizeState,parseImport,setDone,stats,STORAGE_KEY,BACKUP_KEY} from '../core.js';

// Published fixtures are independent inputs: never regenerate them from the current plan.
const fixtures=Object.fromEntries(['35','37','381'].map(version=>[
  version,JSON.parse(readFileSync(new URL(`./fixtures/plan-v${version}.json`,import.meta.url),'utf8'))
]));
const previous=normalizePlan(fixtures['37']);
const released=normalizePlan(fixtures['381']);
const current=normalizePlan(TRAINING_PLAN);
const from='2026-12-11';
const hills=new Map([['2026-12-19',4],['2027-01-02',5],['2027-01-16',6]]);
const currentById=new Map(current.workouts.map(w=>[w.id,w]));
const oldById=new Map(previous.workouts.map(w=>[w.id,w]));
const releasedById=new Map(released.workouts.map(w=>[w.id,w]));
const stateFor=(version='37')=>normalizeState({version:1,plan:structuredClone(fixtures[version]),progress:{},updatedAt:'2026-12-10T17:14:00.000Z'});
const find=(state,id)=>state.plan.workouts.find(w=>w.id===id);
const on=(date,code)=>current.workouts.find(w=>w.date===date&&(!code||w.sessionCode===code));
const block=(workout,id)=>workout.steps.find(s=>s.id===id);
const without=(value,keys)=>Object.fromEntries(Object.entries(value).filter(([key])=>!keys.includes(key)));
const textOf=workout=>[workout.instructions,workout.zone,...workout.steps.map(s=>`${s.title} ${s.details}`)].join('\n');

test('3.8 / 01 — the December boundary preserves historical entries, every ID and every calendar window',()=>{
  assert.equal(PLAN_REVISION,6);
  assert.equal(current.workouts.length,91);
  assert.equal(new Set(current.workouts.map(w=>w.id)).size,91);
  assert.deepEqual(current.workouts.map(w=>w.id),previous.workouts.map(w=>w.id));
  assert.equal(current.goalSummary,previous.goalSummary);
  assert.equal(current.targetDate,previous.targetDate);
  for(const workout of current.workouts){
    const old=oldById.get(workout.id);
    for(const key of ['date','sessionCode','startTime','endTime','durationMinutes','type','optional','weekNumber','runKind']){
      assert.deepEqual(workout[key],old[key],`${workout.id}: ${key}`);
    }
    if(workout.date<from)assert.deepEqual(workout,old,`Unchanged history: ${workout.id}`);
    if(!['S','B'].includes(workout.sessionCode)){
      // Weekly summaries may describe the new hill alternative; Tuesday's
      // instructions may acknowledge the equipment without changing its work.
      const mutable=workout.sessionCode==='T'?['weekGoal','instructions']:['weekGoal'];
      assert.deepEqual(without(workout,mutable),without(old,mutable),`No extra workload: ${workout.id}`);
    }
  }
  assert.equal(on(from).type,'rest');
  assert.match(block(on('2026-12-12','B'),'row').title,/Bandklimmz/i);
  for(const week of new Set(current.workouts.map(w=>w.weekNumber))){
    const entries=current.workouts.filter(w=>w.weekNumber===week);
    assert.ok(entries.filter(w=>w.type!=='rest').length<=5,`Week ${week}: no additional day`);
  }
});

test('3.8 / 02 — two weekly pull-up blocks use conservative doses and retain the legacy pulling-step ID',()=>{
  const thirdSetDates=new Set(['2027-01-07','2027-01-14','2027-01-21']);
  for(const workout of current.workouts.filter(w=>w.date>=from&&['S','B'].includes(w.sessionCode))){
    const old=oldById.get(workout.id),pull=block(workout,'row');
    assert.ok(pull,`${workout.id}: row flags still address a block`);
    assert.match(pull.title,/Bandklimmz/i);
    assert.match(pull.title,/3–5/);
    assert.match(pull.details,/2 Min\. Satzpause/);
    assert.match(pull.details,/2–3 Sek\..*absenken/);
    assert.match(pull.details,/ohne Schwung/);
    assert.ok(workout.steps.indexOf(pull)<workout.steps.indexOf(block(workout,'pushups')));
    assert.deepEqual(block(workout,'pushups'),block(old,'pushups'),`${workout.id}: push-up work stays intact`);
    for(const id of ['squat','hinge','calves','bridge']){
      assert.deepEqual(block(workout,id),block(old,id),`${workout.id}: ${id}`);
    }
    if(thirdSetDates.has(workout.date)){
      assert.match(pull.title,/2–3 × 3–5/);
      assert.match(pull.details,/zweimal.*5 sauberen Wiederholungen.*gut vertragen/);
      assert.match(pull.details,/sonst bei 2 Sätzen/);
    }else assert.match(pull.title,/· 2 × 3–5/);
    if(workout.sessionCode==='S'){
      assert.match(pull.details,/2 saubere Wiederholungen Reserve/);
      assert.match(block(workout,'scapula')?.title||'',/1 × 4–6/);
    }else{
      assert.match(pull.details,/3–4 saubere Wiederholungen Reserve/);
      assert.match(pull.details,/Restmüdigkeit.*Zugteil auslassen/);
      assert.equal(block(workout,'scapula'),undefined);
    }
    assert.equal(new Set(workout.steps.map(s=>s.id)).size,workout.steps.length);
  }
  for(const workout of current.workouts.filter(w=>w.sessionCode==='T')){
    assert.deepEqual(workout.steps,oldById.get(workout.id).steps,workout.id);
    assert.match(block(workout,'row').title,/Kettlebell-Rudern/);
  }
});

test('3.8 / 03 — exactly three hill replacements use distances for warm-up, short efforts, every walking recovery and cooldown',()=>{
  const actual=current.workouts.filter(w=>/Berganläufe/.test(block(w,'run')?.title||''));
  assert.deepEqual(actual.map(w=>w.date),[...hills.keys()]);
  for(const workout of actual){
    const reps=hills.get(workout.date),main=block(workout,'run');
    assert.equal(workout.runKind,'interval');
    const meters=1500+reps*(40+200)+1000;
    assert.equal(Math.round(workout.runDistanceKm*1000),meters,'Planned distance includes the final walking recovery');
    assert.equal(workout.durationMinutes,95,'The original calendar reservation stays intact');
    assert.equal(workout.durationLabel,`${(meters/1000).toFixed(2).replace('.',',')} km inkl. Gehpausen + Kraft`);
    assert.equal(block(workout,'run-warmup').title,'Einlaufen · 1,50 km');
    assert.match(block(workout,'run-warmup').details,/^1,50 km locker/);
    assert.equal(block(workout,'run-cooldown').title,'Auslaufen · 1,00 km');
    assert.match(block(workout,'run-cooldown').details,/^1,00 km (?:sehr )?locker/);
    assert.equal(main.title,`Berganläufe · ${reps} × 0,04 km`);
    assert.match(main.details,new RegExp(`^${reps} × 0,04 km`));
    assert.match(main.details,/Nach jedem Anlauf 0,20 km.*gehen/);
    assert.match(main.details,new RegExp(`${reps} Erholungswege, auch nach dem letzten Anlauf`));
    assert.match(main.details,/auch nach dem letzten Anlauf/);
    assert.match(main.details,/7–8\/10, kein maximaler Sprint/);
    assert.match(main.details,/flacher Strecke/);
    assert.match(main.details,/Ohne geeigneten Hügel[^.\n]*0,04(?: |-)?km/);
    assert.match(main.details,/gut erholt/);
    assert.match(main.details,/länger/);
    assert.doesNotMatch([workout.title,workout.description,workout.focus,workout.weekGoal,main.title,main.details,workout.instructions].join('\n'),/8\s*[-–]?\s*(?:Sek|Sekunden)|120\s*Sek|12\s*Min\.|10\s*Min\.|Lauf nach Zeit|Distanz ergibt sich aus dem Tempo/);
    assert.match(workout.instructions,/Tageslicht/);
    assert.match(workout.instructions,/Glätte/);
    assert.match(workout.instructions,/Rolle oder Pause/);
    assert.match(workout.instructions,/^Berganläufe ersetzen die langen Intervalle\./);
    assert.doesNotMatch(textOf(workout),/Keine geplanten Gehblöcke/);
    if(reps>4)assert.match(main.details,/nur steigern.*gut vertragen.*sonst/s);
    const ids=workout.steps.map(s=>s.id);
    assert.ok(ids.indexOf('run-warmup')<ids.indexOf('run'));
    assert.ok(ids.indexOf('run')<ids.indexOf('run-cooldown'));
    assert.ok(ids.indexOf('run-cooldown')<ids.indexOf('warmup'));
  }
});

test('3.8 / 04 — ordinary intervals, easy running and existing technique explanations remain available',()=>{
  const runIds=new Set(['run','run-warmup','knee-march','quick-feet','body-check','pace-guess']);
  for(const workout of current.workouts.filter(w=>w.runKind&&!hills.has(w.date))){
    const old=oldById.get(workout.id);
    assert.equal(workout.runDistanceKm,old.runDistanceKm,workout.id);
    assert.deepEqual(workout.steps.filter(s=>runIds.has(s.id)),old.steps.filter(s=>runIds.has(s.id)),workout.id);
  }
  for(const [date,reps] of [['2027-01-09',4],['2027-01-23',5],['2027-01-30',5]]){
    assert.match(block(on(date,'B'),'run').title,new RegExp(`${reps} × 400 m`));
  }
  assert.match(block(on('2026-12-27','B'),'run').title,/4 × 200 m/);
  for(const date of ['2027-01-02','2027-01-16']){
    const workout=on(date,'B'),old=oldById.get(workout.id);
    for(const id of ['knee-march','quick-feet']){
      assert.deepEqual(block(workout,id),block(old,id),`${date}: ${id}`);
      assert.ok(exerciseHelpFor(block(workout,id)).length>0);
      assert.equal(exerciseHelpFor({...block(workout,id),details:'Meine eigene Ausführung'}),'');
    }
  }
  for(const workout of current.workouts){
    const shipped=releasedById.get(workout.id);
    if(!hills.has(workout.date)){
      assert.deepEqual(without(workout,['weekGoal']),without(shipped,['weekGoal']),`${workout.id}: the distance update changes no other workload`);
    }else{
      const runBlocks=new Set(['run-warmup','run','run-cooldown']);
      assert.deepEqual(workout.steps.filter(s=>!runBlocks.has(s.id)),shipped.steps.filter(s=>!runBlocks.has(s.id)),`${workout.id}: strength and technique stay exactly as shipped`);
    }
  }
});

test('3.8 / 05 — a real revision-4 state upgrades future entries without mutating input or partial progress',()=>{
  const state=stateFor(),id='tpab-2026-12-19-b';
  state.progress[id]={done:false,steps:{run:true,row:true,pushups:false},note:'Erst laufen, Kraft später.\nÄ, ö, ß, 💪',completedAt:null};
  const input=JSON.stringify(state),next=updateClientPlanState(state);
  assert.equal(state.plan.revision,4);
  assert.equal(JSON.stringify(state),input);
  assert.equal(next.plan.revision,6);
  assert.equal(next.updatedAt,state.updatedAt);
  assert.deepEqual(next.progress,state.progress);
  assert.equal(next.progress[id].steps.row,true);
  for(const old of state.plan.workouts){
    assert.deepEqual(find(next,old.id),old.date<from?old:currentById.get(old.id),old.id);
  }
  assert.equal(STORAGE_KEY,'pista.state.v1');
  assert.equal(BACKUP_KEY,'pista.previous.v1');
});

test('3.8 / 06 — completed past/future training, completed rest, timestamps and Unicode notes survive verbatim',()=>{
  const state=stateFor();
  const completed=['tpab-2026-12-10-s','tpab-2026-12-12-b','tpab-2026-12-19-b','tpab-2027-01-01-rest'];
  for(const id of completed){
    setDone(state,id,true,'2026-12-10T17:15:00.000Z');
    state.progress[id].note='Eigener Verlauf: Knie okay; café, 東京 und 🏃‍♀️.\nZweite Zeile bleibt.';
    for(const s of find(state,id).steps)state.progress[id].steps[s.id]=true;
  }
  const before=JSON.stringify(state),beforeStats=stats(state),next=updateClientPlanState(state);
  for(const id of completed){
    assert.deepEqual(find(next,id),find(state,id),id);
    assert.deepEqual(next.progress[id],state.progress[id],id);
  }
  assert.equal(JSON.stringify(state),before);
  assert.deepEqual(stats(next),beforeStats);
  assert.deepEqual(find(next,'tpab-2027-01-16-b'),currentById.get('tpab-2027-01-16-b'));
});

test('3.8 / 07 — personal edits, moved/deleted entries, added sessions and custom plan metadata are protected',()=>{
  for(const version of ['35','37']){
    const state=stateFor(version),edited=find(state,'tpab-2026-12-19-b'),moved=find(state,'tpab-2027-01-02-b');
    edited.steps.push({id:'personal-drill',title:'Eigene Übung',details:'Mit der Trainerin vereinbart.'});
    edited.description='Eigene Belastungsanpassung';
    moved.date='2027-01-03';moved.startTime='11:00';moved.endTime='12:35';
    const added={...structuredClone(find(state,'tpab-2027-01-04-u')),id:'my-own-recovery',date:'2027-01-03',title:'Eigener Termin'};
    state.plan.workouts.push(added);
    const deleted=['tpab-2027-01-07-s','tpab-2027-01-03-rest'];
    state.plan.workouts=state.plan.workouts.filter(w=>!deleted.includes(w.id));
    Object.assign(state.plan,{title:'Mein eigener Plan',description:'Jede Woche ein lockerer Lauf nach meiner Absprache.',targetDate:'2027-07-17',targetLabel:'Mein bestätigter Termin',goalSummary:'Meine eigene Zielnotiz'});
    state.progress[moved.id]={done:false,steps:{row:true},note:'Absichtlich verschoben',completedAt:null};
    const input=JSON.stringify(state),next=updateClientPlanState(state);
    for(const w of [edited,moved,added])assert.deepEqual(find(next,w.id),w,`${version}: ${w.id}`);
    for(const id of deleted)assert.equal(find(next,id),undefined,`${version}: deletion ${id}`);
    assert.deepEqual(next.plan.workouts.map(w=>w.id),state.plan.workouts.map(w=>w.id));
    assert.equal(next.plan.workouts.some(w=>w.date==='2027-01-02'),false,'Do not fill the deliberately vacated date');
    for(const key of ['title','description','targetDate','targetLabel','goalSummary'])assert.equal(next.plan[key],state.plan[key]);
    assert.deepEqual(next.progress,state.progress);
    assert.equal(JSON.stringify(state),input);
  }
});

test('3.8 / 08 — late installation preserves every earlier open day and invalid dates cannot bypass December 11',()=>{
  for(const version of ['35','37']){
    for(const cutoff of ['2026-12-11','2026-12-20','2027-01-17','2027-02-01']){
      const state=stateFor(version),next=updateClientPlanState(state,cutoff);
      for(const old of state.plan.workouts){
        assert.deepEqual(find(next,old.id),old.date<cutoff?old:currentById.get(old.id),`${version} / ${cutoff} / ${old.id}`);
      }
      assert.deepEqual(next.progress,state.progress);
      assert.equal(next.plan.revision,6);
    }
  }
  for(const invalidOrEarly of [undefined,null,'not-a-date','2026-11-11','2026-12-10','2026-13-40']){
    const state=stateFor('35'),next=updateClientPlanState(state,invalidOrEarly);
    for(const old of state.plan.workouts.filter(w=>w.date<from))assert.deepEqual(find(next,old.id),old);
    assert.deepEqual(find(next,'tpab-2026-12-12-b'),currentById.get('tpab-2026-12-12-b'));
  }
});

test('3.8 / 09 — both revision-3 entries and mixed 3.5/3.7 client histories upgrade through their published fingerprints',()=>{
  const mixed=stateFor(),older=stateFor('35');
  for(const id of ['tpab-2026-12-12-b','tpab-2027-01-02-b','tpab-2027-01-16-b']){
    const index=mixed.plan.workouts.findIndex(w=>w.id===id);
    mixed.plan.workouts[index]=structuredClone(find(older,id));
  }
  for(const state of [stateFor('35'),mixed]){
    const next=updateClientPlanState(state);
    for(const old of state.plan.workouts){
      assert.deepEqual(find(next,old.id),old.date<from?old:currentById.get(old.id),old.id);
    }
    assert.equal(next.plan.workouts.length,state.plan.workouts.length);
  }
});

test('3.8 / 10 — backup/restore, repeated opening and independent clients retain state; foreign/newer plans pass through',()=>{
  const state=stateFor(),id='tpab-2027-01-16-b';
  state.progress[id]={done:false,steps:{run:true,row:true,pushups:false,'knee-march':true},note:'Teilfortschritt mit Band\nß & 💪',completedAt:null};
  setDone(state,'tpab-2026-12-10-s',true,'2026-12-10T17:16:00.000Z');
  const next=updateClientPlanState(state);
  const restored=parseImport(JSON.stringify({kind:'pista-backup',state:next})).state;
  for(const [workoutId,p] of Object.entries(state.progress)){
    const saved=restored.progress[workoutId];
    assert.equal(saved.done,p.done);assert.equal(saved.completedAt,p.completedAt);assert.equal(saved.note,p.note);
    for(const [stepId,done] of Object.entries(p.steps))assert.equal(saved.steps[stepId],done,`${workoutId}: ${stepId}`);
  }
  assert.strictEqual(updateClientPlanState(next),next);
  assert.strictEqual(updateClientPlanState(restored,'2027-01-20'),restored);
  const independent=updateClientPlanState(stateFor());
  find(next,id).steps[0].details='Changed only in this client';
  assert.deepEqual(find(independent,id),currentById.get(id));
  assert.deepEqual(normalizePlan(TRAINING_PLAN).workouts.find(w=>w.id===id),currentById.get(id));
  for(const revision of [6,7]){
    const newer=stateFor();newer.plan.revision=revision;
    newer.plan.workouts=newer.plan.workouts.filter(w=>w.id!==id);
    assert.strictEqual(updateClientPlanState(newer),newer);
  }
  const foreign=stateFor();foreign.plan.id='another-training-plan';
  assert.strictEqual(updateClientPlanState(foreign),foreign);
});
