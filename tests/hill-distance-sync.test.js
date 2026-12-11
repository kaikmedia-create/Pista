import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePlan} from '../core.js';
import {buildIntervalsEvent,canSyncRunningWorkout,structuredRun,createIntervalsClient} from '../intervals-sync.js';

const planId = 'tp-ab-2026-2027';
// Independent examples of the published schema-v1 text contract. Expected
// distances are explicit, not imported from the production training schedule.
const hill = (reps = 4, date = '2026-12-19') => ({
  id: 'tpab-' + date + '-b', date, title: 'Berganläufe & Kraft',
  type: 'other', runKind: 'interval', runDistanceKm: ({4:3.46,5:3.70,6:3.94})[reps],
  steps: [
    {id: 'run-warmup', title: 'Einlaufen · 1,50 km', details: '1,50 km locker einlaufen, danach kurz die Gelenke bewegen.'},
    {id: 'run', title: 'Berganläufe · ' + reps + ' × 0,04 km', details: reps + ' × 0,04 km (40 m) kontrolliert bergauf beschleunigen, Anstrengung 7–8/10, kein maximaler Sprint. Nach jedem Anlauf 0,20 km langsam gehen (' + reps + ' Erholungswege, auch nach dem letzten Anlauf). Erst vollständig erholt wieder starten; bei Bedarf die Uhr pausieren.'},
    {id: 'run-cooldown', title: 'Auslaufen · 1,00 km', details: '1,00 km locker auslaufen. Danach nur gut erholt den leichten Kraftteil machen.'},
    {id: 'row', title: 'Bandklimmzüge', details: '2 × 3–5 Wiederholungen mit Reserve.'}
  ]
});

test('distance hill doses include every recovery walk and preserve exact whole metres', () => {
  for (const [reps,date,total] of [[4,'2026-12-19',3460],[5,'2027-01-02',3700],[6,'2027-01-16',3940]]) {
    const workout=hill(reps,date), model=structuredRun(workout);
    assert.equal(canSyncRunningWorkout(workout),true);
    assert.deepEqual(model,{kind:'hill-distance',total,reps,fast:40,recover:200,recoveryCount:reps,
      warmMeters:1500,coolMeters:1000,effort:'7–8/10'});
    assert.equal('totalSeconds' in model,false);
    assert.equal('fastSeconds' in model,false);
  }
});

test('distance hill watch steps contain no time target and retain the final recovery', () => {
  for (const [reps,total] of [[4,3460],[5,3700],[6,3940]]) {
    const event=buildIntervalsEvent(hill(reps),planId);
    const steps=event.description.split('\n').filter(line=>line.startsWith('- '));
    assert.equal(steps.length,2+2*reps);
    assert.match(steps[0],/1500mtr intensity=warmup$/);
    assert.match(steps.at(-1),/1km intensity=cooldown$/);
    for(let i=0;i<reps;i++) {
      assert.match(steps[1+2*i],/Kontrolliert bergauf.*40mtr intensity=active$/);
      assert.match(steps[2+2*i],/Langsam zurueckgehen, vollstaendig erholen; bei Bedarf Uhr pausieren 200mtr intensity=recovery$/);
    }
    const exportedMeters=steps.reduce((sum,line)=>{
      const match=/(\d+)(mtr|km) intensity=\w+$/.exec(line);
      assert.ok(match,'Every hill watch step must have an explicit distance');
      return sum+Number(match[1])*(match[2]==='km'?1000:1);
    },0);
    assert.equal(exportedMeters,total);
    assert.doesNotMatch(event.description,/\b\d+(?:m|s|h)\b|\bbpm\b|\bPace\b|\d+:\d+\/km|Bandklimmz/);
  }
});

test('distance hills survive schema-v1 JSON round trips without plan mutation', () => {
  const original=hill(), before=JSON.stringify(original);
  const restored=normalizePlan(JSON.parse(JSON.stringify({schemaVersion:1,id:planId,title:'Testplan',workouts:[original]}))).workouts[0];
  assert.equal(restored.runDistanceKm,3.46);
  assert.deepEqual(structuredRun(restored),structuredRun(original));
  assert.deepEqual(buildIntervalsEvent(restored,planId),buildIntervalsEvent(original,planId));
  assert.equal(JSON.stringify(original),before);
});

test('decimal comma and decimal point describe identical exact metre distances', () => {
  const original=hill(), alternate=structuredClone(original);
  alternate.runDistanceKm=3.4600000000000004;
  for(const step of alternate.steps) {
    for(const key of ['title','details'])step[key]=step[key]
      .replaceAll('1,50','1.500').replaceAll('0,04','0.040').replaceAll('0,20','0.200').replaceAll('1,00','1.000');
  }
  assert.deepEqual(structuredRun(alternate),structuredRun(original));
  assert.deepEqual(buildIntervalsEvent(alternate,planId),buildIntervalsEvent(original,planId));
});

test('inconsistent distance hill titles, details, recovery counts and totals fail closed', () => {
  const edits=[
    ['wrong total',w=>{w.runDistanceKm=3.45;}],
    ['sub-metre total',w=>{w.runDistanceKm=3.4601;}],
    ['zero total',w=>{w.runDistanceKm=0;}],
    ['non-finite total',w=>{w.runDistanceKm=Infinity;}],
    ['repetition title mismatch',w=>{w.steps[1].title='Berganläufe · 6 × 0,04 km';}],
    ['distance title mismatch',w=>{w.steps[1].title='Berganläufe · 4 × 0,05 km';}],
    ['repetition details mismatch',w=>{w.steps[1].details=w.steps[1].details.replace(/^4 ×/,'5 ×');}],
    ['distance details mismatch',w=>{w.steps[1].details=w.steps[1].details.replace('0,04 km','0,05 km');}],
    ['parenthetical metres mismatch',w=>{w.steps[1].details=w.steps[1].details.replace('(40 m)','(400 m)');}],
    ['missing parenthetical confirmation',w=>{w.steps[1].details=w.steps[1].details.replace(' (40 m)','');}],
    ['too few recovery walks',w=>{w.steps[1].details=w.steps[1].details.replace('(4 Erholungswege','(3 Erholungswege');}],
    ['different recovery distance',w=>{w.steps[1].details=w.steps[1].details.replace('0,20 km','0,10 km');}],
    ['missing final recovery',w=>{w.steps[1].details=w.steps[1].details.replace('auch nach dem letzten Anlauf','nur zwischen den Anläufen');}],
    ['recovery still timed',w=>{w.steps[1].details=w.steps[1].details.replace('0,20 km langsam gehen','120 Sek. gehen oder stehen');}],
    ['duplicate recovery prescription',w=>{w.steps[1].details+=' Nach jedem Anlauf 0,10 km langsam gehen (4 Erholungswege, auch nach dem letzten Anlauf).';}],
    ['invalid second recovery prescription',w=>{w.steps[1].details+=' Nach jedem Anlauf 20 Sek. gehen.';}],
    ['warmup title mismatch',w=>{w.steps[0].title='Einlaufen · 1,40 km';}],
    ['warmup details mismatch',w=>{w.steps[0].details='1,40 km locker einlaufen.';}],
    ['cooldown title mismatch',w=>{w.steps[2].title='Auslaufen · 0,90 km';}],
    ['cooldown details mismatch',w=>{w.steps[2].details='0,90 km locker auslaufen.';}],
    ['warmup still timed',w=>{w.steps[0].title='Einlaufen · 12 Min.';w.steps[0].details='12 Min. locker einlaufen.';}],
    ['missing cooldown',w=>{w.steps.splice(2,1);}],
    ['duplicate run block',w=>{w.steps.push({...w.steps[1]});}],
    ['duplicate warmup block',w=>{w.steps.push({...w.steps[0]});}],
    ['duplicate cooldown block',w=>{w.steps.push({...w.steps[2]});}],
    ['maximal effort',w=>{w.steps[1].details=w.steps[1].details.replace('Anstrengung 7–8/10','Anstrengung 9–10/10');}],
    ['reversed effort range',w=>{w.steps[1].details=w.steps[1].details.replace('Anstrengung 7–8/10','Anstrengung 8–7/10');}],
    ['unstructured details',w=>{w.steps[1].details='Mein selbst geschriebenes Training.';}]
  ];
  for(const [name,edit] of edits) {
    const workout=hill();edit(workout);
    assert.throws(()=>buildIntervalsEvent(workout,planId),/Berganl|Laufabschnitte|Intervalle/,name);
  }
});

test('zero, sub-metre and implausible short-hill distances are rejected even with matching totals', () => {
  const cases=[
    {warm:'0,00',fast:'0,04',metres:40,recover:'0,20',cool:'1,00',total:1.96},
    {warm:'1,50',fast:'0,04',metres:40,recover:'0,20',cool:'0,00',total:2.46},
    {warm:'1,50',fast:'0,00',metres:0,recover:'0,20',cool:'1,00',total:3.30},
    {warm:'1,50',fast:'0,001',metres:1,recover:'0,20',cool:'1,00',total:3.304},
    {warm:'1,50',fast:'0,0401',metres:40,recover:'0,20',cool:'1,00',total:3.4604},
    {warm:'1,50',fast:'0,40',metres:400,recover:'0,20',cool:'1,00',total:4.90},
    {warm:'1,50',fast:'0,04',metres:40,recover:'0,00',cool:'1,00',total:2.66},
    {warm:'1,50',fast:'0,04',metres:40,recover:'0,02',cool:'1,00',total:2.74},
    {warm:'1,50',fast:'0,04',metres:40,recover:'2,00',cool:'1,00',total:10.66},
    {warm:'10,00',fast:'0,04',metres:40,recover:'0,20',cool:'1,00',total:11.96}
  ];
  for(const values of cases) {
    const workout=hill();workout.runDistanceKm=values.total;
    workout.steps[0].title='Einlaufen · '+values.warm+' km';
    workout.steps[0].details=values.warm+' km locker einlaufen.';
    workout.steps[1].title='Berganläufe · 4 × '+values.fast+' km';
    workout.steps[1].details=workout.steps[1].details.replace('0,04 km',values.fast+' km')
      .replace('(40 m)','('+values.metres+' m)').replace('0,20 km',values.recover+' km');
    workout.steps[2].title='Auslaufen · '+values.cool+' km';
    workout.steps[2].details=values.cool+' km locker auslaufen.';
    assert.throws(()=>buildIntervalsEvent(workout,planId),/Berganl|Laufabschnitte|Intervalle/,JSON.stringify(values));
  }
});

test('switching a timed hill to distance updates the same external calendar ID', () => {
  const old=hill();old.runDistanceKm=0;
  old.steps[0]={id:'run-warmup',title:'Einlaufen · 12 Min.',details:'12 Min. locker einlaufen.'};
  old.steps[1]={id:'run',title:'Berganläufe · 4 × 8 Sek.',details:'4 × 8 Sek. kontrolliert bergauf. Nach jedem Anlauf 120 Sek. gehen oder stehen (4 Erholungspausen, auch nach dem letzten Anlauf). Anstrengung 7–8/10, kein Vollgas.'};
  old.steps[2]={id:'run-cooldown',title:'Auslaufen · 10 Min.',details:'10 Min. locker auslaufen.'};
  const timed=buildIntervalsEvent(old,planId),distance=buildIntervalsEvent(hill(),planId),progressed=buildIntervalsEvent(hill(5),planId);
  assert.equal(timed.external_id,'pista:v1:tp-ab-2026-2027:tpab-2026-12-19-b');
  assert.equal(distance.external_id,timed.external_id);
  assert.equal(progressed.external_id,distance.external_id);
  assert.notEqual(distance.description,timed.description);
  assert.notEqual(progressed.description,distance.description);
  assert.equal(distance.start_date_local,'2026-12-19T00:00:00');
});

test('one invalid distance hill blocks the whole batch before the first write', async () => {
  const calls=[];
  const client=createIntervalsClient({fetchImpl:async(url,options)=>{
    calls.push(options.method);return {ok:true,json:async()=>[]};
  }});
  await client.connect('fixture-hill-key','2026-12-11');
  const invalid=hill(5,'2027-01-02');invalid.runDistanceKm=3.50;
  await assert.rejects(client.sync(planId,[hill(),invalid]),/widersprechen/);
  assert.deepEqual(calls,['GET']);
});

test('distance hill upserts are repeatable and never mutate stored progress or send notes', async () => {
  const state={plan:{id:planId,workouts:[hill()]},progress:{'tpab-2026-12-19-b':{done:false,note:'Meine Notiz 🏃',steps:{row:true}}}};
  const before=JSON.stringify(state),payloads=[];
  const client=createIntervalsClient({fetchImpl:async(url,options)=>{
    assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');
    if(options.method==='GET')return {ok:true,json:async()=>[]};
    assert.match(url,/\/events\/bulk\?upsert=true$/);
    const events=JSON.parse(options.body);payloads.push(events);
    return {ok:true,json:async()=>events.map(event=>({...event,workout_doc:{steps:[{distance:1500}]}}))};
  }});
  await client.connect('fixture-hill-key','2026-12-11');
  assert.equal((await client.sync(planId,state.plan.workouts)).count,1);
  assert.equal((await client.sync(planId,state.plan.workouts)).count,1);
  assert.deepEqual(payloads[0],payloads[1]);
  assert.equal(payloads[0][0].description,buildIntervalsEvent(hill(),planId).description);
  assert.equal(JSON.stringify(state),before);
  assert.doesNotMatch(JSON.stringify(payloads),/fixture-hill-key|Meine Notiz/);
  client.disconnect();
  assert.equal(client.connected,false);
});
