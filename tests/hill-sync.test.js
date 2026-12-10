import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePlan} from '../core.js';
import {buildIntervalsEvent,canSyncRunningWorkout,structuredRun,createIntervalsClient} from '../intervals-sync.js';

const planId = 'tp-ab-2026-2027';
// Independent examples of the public, schema-v1 step format. These tests do not
// derive the expected repetitions or pauses from production schedule constants.
const hill = (reps = 4, date = '2026-12-19') => ({
  id: 'tpab-' + date + '-b', date, title: 'Berganläufe & Kraft',
  type: 'other', runKind: 'interval', runDistanceKm: 0,
  steps: [
    {id: 'run-warmup', title: 'Einlaufen · 12 Min.', details: '12 Min. locker einlaufen, danach kurz die Gelenke bewegen.'},
    {id: 'run', title: 'Berganläufe · ' + reps + ' × 8 Sek.', details: reps + ' × 8 Sek. kontrolliert bergauf. Nach jedem Anlauf 120 Sek. gehen oder stehen (' + reps + ' Erholungspausen, auch nach dem letzten Anlauf). Anstrengung 7–8/10, kein Vollgas.'},
    {id: 'run-cooldown', title: 'Auslaufen · 10 Min.', details: '10 Min. locker auslaufen, ohne zusätzlich Kilometer aufzufüllen.'},
    {id: 'row', title: 'Bandklimmzüge', details: '2 × 3–5 Wiederholungen mit Reserve.'}
  ]
});

test('timed hill doses count all recovery including the final pause without inventing distance', () => {
  for (const [reps,date,totalSeconds] of [[4,'2026-12-19',1832],[5,'2027-01-02',1960],[6,'2027-01-16',2088]]) {
    const w=hill(reps,date), model=structuredRun(w);
    assert.equal(canSyncRunningWorkout(w),true);
    assert.deepEqual(model,{kind:'hill',reps,fastSeconds:8,recoverSeconds:120,recoveryCount:reps,
      warmSeconds:720,coolSeconds:600,totalSeconds,effort:'7–8/10'});
    assert.equal('total' in model,false);
    assert.equal('warmMeters' in model,false);
  }
});

test('watch description has one warmup, n eight-second efforts, n full pauses and one cooldown', () => {
  for (const n of [4,5,6]) {
    const event=buildIntervalsEvent(hill(n),planId);
    const steps=event.description.split('\n').filter(line=>line.startsWith('- '));
    assert.equal(steps.length,2+2*n);
    assert.match(steps[0],/12m intensity=warmup$/);
    assert.match(steps.at(-1),/10m intensity=cooldown$/);
    for(let i=0;i<n;i++) {
      assert.match(steps[1+2*i],/8s intensity=active$/);
      assert.match(steps[2+2*i],/Gehen oder stehen.*2m intensity=recovery$/);
    }
    assert.doesNotMatch(event.description,/\d+(?:mtr|km)\b|\d+\s*bpm\b|\d+:\d+\/km|Bandklimmz/);
  }
});

test('schema-v1 normalization and JSON roundtrip retain all information needed for timed sync', () => {
  const original=hill(), before=JSON.stringify(original);
  const restored=normalizePlan(JSON.parse(JSON.stringify({schemaVersion:1,id:planId,title:'Testplan',workouts:[original]}))).workouts[0];
  assert.deepEqual(structuredRun(restored),structuredRun(original));
  assert.deepEqual(buildIntervalsEvent(restored,planId),buildIntervalsEvent(original,planId));
  assert.equal(JSON.stringify(original),before);
});

test('inconsistent or incomplete hill instructions are rejected before creating a watch workout', () => {
  const edits=[
    w=>{w.runDistanceKm=4.2;},
    w=>{w.steps[1].title='Berganläufe · 6 × 8 Sek.';},
    w=>{w.steps[1].details=w.steps[1].details.replace(/^4 × 8/,'4 × 10');},
    w=>{w.steps[1].details=w.steps[1].details.replace('(4 Erholungspausen','(3 Erholungspausen');},
    w=>{w.steps[1].details=w.steps[1].details.replace('120 Sek. gehen','30 Sek. gehen');},
    w=>{w.steps[1].details=w.steps[1].details.replace('auch nach dem letzten Anlauf','nur zwischen den Anläufen');},
    w=>{w.steps[1].details=w.steps[1].details.replace('Anstrengung 7–8/10','Anstrengung 9–10/10');},
    w=>{w.steps[0].details='5 Min. locker einlaufen.';},
    w=>{w.steps[2].title='Auslaufen · 0 Min.';},
    w=>{w.steps.splice(2,1);},
    w=>{w.steps.push({...w.steps[1]});},
    w=>{w.steps[1].details='Ein selbst geschriebenes Training ohne eindeutige Vorgaben.';}
  ];
  for(const [index,edit] of edits.entries()) {
    const w=hill();edit(w);
    assert.throws(()=>buildIntervalsEvent(w,planId),/Berganl|Laufabschnitte/,'invalid case '+index);
  }
});

test('timed hill upload retains the same external ID when the planned repetitions change', () => {
  const before=buildIntervalsEvent(hill(4),planId),after=buildIntervalsEvent(hill(5),planId);
  assert.equal(before.external_id,'pista:v1:tp-ab-2026-2027:tpab-2026-12-19-b');
  assert.equal(after.external_id,before.external_id);
  assert.equal(after.start_date_local,'2026-12-19T00:00:00');
  assert.notEqual(after.description,before.description);
});

test('one invalid timed workout blocks the whole batch before the first write', async () => {
  const calls=[];
  const client=createIntervalsClient({fetchImpl:async(url,options)=>{
    calls.push(options.method);return {ok:true,json:async()=>[]};
  }});
  await client.connect('fixture-hill-key','2026-12-10');
  const invalid=hill(5,'2027-01-02');
  invalid.steps[1].details=invalid.steps[1].details.replace('120 Sek.','20 Sek.');
  await assert.rejects(client.sync(planId,[hill(),invalid]),/widersprechen/);
  assert.deepEqual(calls,['GET']);
});

test('mocked hill upsert sends complete steps twice without modifying local plan or progress', async () => {
  const state={plan:{id:planId,workouts:[hill()]},progress:{'tpab-2026-12-19-b':{done:false,note:'Meine Notiz 🏃',steps:{row:true}}}};
  const before=JSON.stringify(state),payloads=[];
  const client=createIntervalsClient({fetchImpl:async(url,options)=>{
    assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');
    if(options.method==='GET')return {ok:true,json:async()=>[]};
    assert.match(url,/\/events\/bulk\?upsert=true$/);
    const events=JSON.parse(options.body);payloads.push(events);
    return {ok:true,json:async()=>events.map(event=>({...event,workout_doc:{steps:[{duration:720}]}}))};
  }});
  await client.connect('fixture-hill-key','2026-12-10');
  assert.equal((await client.sync(planId,state.plan.workouts)).count,1);
  assert.equal((await client.sync(planId,state.plan.workouts)).count,1);
  assert.deepEqual(payloads[0],payloads[1]);
  assert.equal(JSON.stringify(state),before);
  assert.doesNotMatch(JSON.stringify(payloads),/fixture-hill-key|Meine Notiz/);
  client.disconnect();
  assert.equal(client.connected,false);
});
