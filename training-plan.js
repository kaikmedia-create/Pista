// Running progression review, 08 November 2026. No private calendar feed or profile.
// Distances include every prescribed running/walking block; calendar windows are not pace targets.
import {days,monday,addDays,normalizePlan} from './core.js';
const PLAN_ID='tp-ab-2026-2027',PLAN_START='2026-11-02',PLAN_END='2027-01-31';
export const PLAN_REVISION=6;
export const TRAINING_UPDATE_FROM='2026-12-11';
const km=n=>n.toFixed(1).replace('.',',');
const step=(id,title,details)=>({id,title,details});

export const RUN_SCHEDULE=[
  {number:1,monday:'2026-11-09',first:'U',a:4,b:4,reps:4,repM:200,recoveryM:200,coolM:1200,effort:6,sets:2,extra:false,goal:'4,0 km locker + 4 × 200 m kontrolliert. Die erste Vergleichswoche, keine Sprints.'},
  {number:2,monday:'2026-11-16',first:'U',a:4,b:4,reps:5,repM:200,recoveryM:200,coolM:800,effort:6,sets:2,extra:false,goal:'8,0 km gesamt. Ein 200-m-Intervall mehr, gleiches kontrolliertes Tempo.'},
  {number:3,monday:'2026-11-23',first:'C',a:4.2,b:4,reps:5,repM:200,recoveryM:200,coolM:800,effort:6,sets:2,extra:true,goal:'4,2 km locker. Die Intervalle bleiben gleich; der dritte Krafttermin startet sehr leicht.'},
  {number:4,monday:'2026-11-30',first:'U',a:4,b:4,reps:4,repM:200,recoveryM:200,coolM:1200,effort:6,sets:2,extra:false,goal:'Entlastung: 4,0 km locker und nur 4 × 200 m. Mit Woche 1 vergleichen, nicht schneller erzwingen.'},
  {number:5,monday:'2026-12-07',first:'U',a:4.2,b:4.2,reps:4,repM:300,recoveryM:200,coolM:1000,effort:7,sets:2,extra:true,goal:'4,2 km locker + 4 × 300 m. Längere Abschnitte, kein zusätzlicher Temposprung.'},
  {number:6,monday:'2026-12-14',first:'U',a:4.4,b:4.2,reps:4,repM:300,recoveryM:200,coolM:1000,effort:7,sets:3,extra:true,goal:'4,4 km locker. Intervalle festigen; den dritten Kraftsatz nur gut erholt ergänzen.'},
  {number:7,monday:'2026-12-21',first:'U',a:4,b:4,reps:4,repM:200,recoveryM:200,coolM:1200,effort:6,sets:2,extra:false,goal:'Weihnachts-Entlastung: 4,0 km locker + kurze Intervalle am Sonntag, 27. Dezember.'},
  {number:8,monday:'2026-12-28',first:'C',a:4.4,b:4.2,reps:4,repM:300,recoveryM:200,coolM:1000,effort:7,sets:2,extra:false,goal:'Den Stand vor Weihnachten wiederholen: 4,4 km locker und 4 × 300 m.'},
  {number:9,monday:'2027-01-04',first:'U',a:4.6,b:4.5,reps:4,repM:400,recoveryM:200,coolM:900,effort:7,sets:3,extra:true,goal:'4,6 km locker + 4 × 400 m. Alle Intervalle möglichst gleichmäßig, nicht maximal.'},
  {number:10,monday:'2027-01-11',first:'C',a:4.8,b:4.5,reps:4,repM:400,recoveryM:200,coolM:900,effort:7,sets:3,extra:true,goal:'4,8 km locker am Freitagvormittag statt Mittwochabend. Samstag dieselben 4 × 400 m.'},
  {number:11,monday:'2027-01-18',first:'U',a:5,b:5,reps:5,repM:400,recoveryM:200,coolM:800,effort:7,sets:3,extra:true,goal:'5,0 km locker + 5 × 400 m: 10,0 Wochenkilometer. Bei Klausurstress nicht steigern.'},
  {number:12,monday:'2027-01-25',first:'U',a:5,b:5,reps:5,repM:400,recoveryM:200,coolM:800,effort:7,sets:2,extra:false,goal:'5,0 km locker und 5 × 400 m festigen. Kraft reduziert; Fortschritt vergleichen, kein zusätzlicher Maximaltest.'},
];
const EASY='Locker / Zone 2: Anstrengung 3–4 von 10, ganze Sätze sprechen können. Nutze deine persönlich eingestellte Uhrzone als Orientierung, nicht als starre Vorgabe. Ohne gemessene Maximalherzfrequenz und verlässliche Zonengrenzen werden keine Pulswerte in Schlägen/min erfunden.';
const QUALITY='Ein Intervalltermin pro Woche ab Woche 1. Einstiegsvoraussetzung: Die gemeldeten 5 km sind aktuell beschwerdefrei möglich. Zu Beginn nur kontrolliert zügig, keine Sprints. Bei starker Restmüdigkeit oder wenn Uni-Sport bereits den harten Laufreiz liefert: denselben Lauf locker absolvieren. Eine Intervalleinheit ist geplant, aber keine Pflicht trotz Schmerzen, Infekt oder Erschöpfung.';
const SAFETY='Nur steigern, wenn die bisherigen Einheiten und der Folgetag gut vertragen wurden. Sonst die letzte gut verträgliche Woche wiederholen; keine ausgefallenen Einheiten nachholen. Bei zunehmenden oder punktuellen Knochen-, Sehnen- oder Gelenkschmerzen stoppen und anhaltende Beschwerden abklären. Bei Fieber oder akutem Infekt kein Training.';
const BAR='Klimmzugoption: Solange keine sichere Stange verfügbar ist, Kettlebell-Rudern nutzen. Rudern ist eine Grundlage, kein vollständiger Ersatz für Klimmzüge. Mit bestätigtem Stangenzugang das Rudern an zwei Krafttagen durch 2 × 3–5 unterstützte Klimmzüge ersetzen, 2 Min. Pause, 2 Wiederholungen Reserve. Nach zwei gut vertragenen Einheiten bis 3 Sätze; Hilfe erst bei durchgehend sauberen 5ern verringern.';
const TIME='Kalender: Zeitfenster sind reservierte Trainingszeiten, keine Vorgabe für deine Laufgeschwindigkeit. Mindestens 60 Min. Uni-Weg plus 15 Min. Wechselpuffer sind eingeplant; bei längerer Fahrt anpassen. Geprüft am 08.11.2026 gegen Kalenderstand 07.11.2026, keine laufende Kalender-Synchronisierung.';
const RUN_RULES=[EASY,QUALITY,'Alle Kilometer einschließlich Einlaufen, Trabpausen und Auslaufen zählen zur angezeigten Distanz. Keine geplanten Gehblöcke. Am Anfang und am Ende besonders ruhig joggen. Bei Glätte, fehlendem Tageslicht oder nicht locker möglicher Ausführung den Lauf auslassen oder durch 25–35 Min. lockere Rolle ersetzen; das ist kein gleichwertiger Laufreiz und wird nicht zusätzlich gemacht. Nicht wegen der Uhrzone schneller werden.',SAFETY,TIME].join('\n\n');
const STRENGTH_RULES=['Progression: Erst Wiederholungen innerhalb des Bereichs erhöhen. Gelingen zweimal alle Sätze am oberen Ende mit 2–3 Wiederholungen Reserve, die Liegestütz-Auflage etwas absenken bzw. eine passende höhere Last nutzen und am unteren Ende neu starten. Nicht gleichzeitig Schwierigkeit, Sätze und Tempo erhöhen. Der dritte Dienstagstermin bleibt bewusst leicht.',BAR,'Prüfungsform: Beim Liegestütz nach dem Ablegen die Hände hinter dem Rücken zusammenführen. Exakte Ausführung und Zählweise von der Sportlehrkraft bestätigen lassen. Die Beschreibungen ersetzen keine Technikkontrolle.',SAFETY,TIME].join('\n\n');
const COMBINED_RULES=[
  'Locker / Zone 2: Sprechtempo, Anstrengung 3–4/10. Persönliche Uhrzonen sind eine Orientierung; ohne verlässliche Zonengrenzen keine erfundenen Pulswerte. Bei kurzen Intervallen nach Gefühl steuern, der Puls reagiert verzögert.',
  QUALITY,
  'Alle Laufteile zählen zur Gesamtdistanz. Keine geplanten Gehblöcke. Bei Glätte oder fehlendem Tageslicht 25–35 Min. lockere Rolle statt Lauf oder pausieren; nicht zusätzlich nachholen.',
  'Kraft: 2–3 Wiederholungen Reserve. Erst Wiederholungen erhöhen; nach zweimal sauberen Sätzen am oberen Ende die Auflage senken oder eine passende Last erhöhen. Nicht mehrere Stellschrauben gleichzeitig steigern. Prüfungsform bestätigen lassen.',
  'Klimmzüge: Rudern ist nur eine Grundlage. Mit sicherer Stange und geeigneter Hilfe an zwei Krafttagen statt Rudern 2 × 3–5 unterstützte Klimmzüge, 2 Min. Pause. Nach zwei gut vertragenen Einheiten bis 3 Sätze; Hilfe erst nach sauberen 5ern reduzieren.',
  SAFETY,TIME
].join('\n\n');
function minutes(t){return +t.slice(0,2)*60 + +t.slice(3);}
function common(w,code,d,start,end){return {id:`tpab-${d}-${code.toLowerCase()}`,date:d,startTime:start,endTime:end,sessionCode:code,optional:false,weekNumber:w.number,weekGoal:w.goal,durationMinutes:minutes(end)-minutes(start)};}
const TECHNIQUE_WEEKS=new Set([1,3,5,8,10,12]);
const BODY_CHECK_WEEKS=new Set([1,3,6,9]);
const PACE_GUESS_WEEKS=new Set([5,8,11]);
// Explanations belong to the app release, not the user's stored plan schema.
const EXERCISE_GUIDES=[
  {exercise:step('knee-march','Kniehebegang · 2 × 15 m','Langsam und aufrecht gehen. Abwechselnd ein Knie anheben und den gegenüberliegenden Arm mitnehmen. Zwischen den beiden Durchgängen kurz lockern.'),explanation:'Wie langsames Marschieren: Hebst du das rechte Knie, kommt der linke Arm nach vorn. Dann wechselst du die Seite. Hebe das Knie nur so hoch, wie es bequem geht. Bleibe aufrecht und setze den Fuß ruhig wieder ab. Es geht um Gleichgewicht und das Zusammenspiel von Armen und Beinen.'},
  {exercise:step('quick-feet','Tippelschritte am Platz · 2 × 10 Sek.','Kleine, lockere Schritte am Platz. Füße nur wenig anheben, Schultern locker lassen. Dazwischen etwa 20 Sek. Pause. Angenehmer Rhythmus, kein Vollgas.'),explanation:'Stelle dich aufrecht hin. Hebe abwechselnd den linken und rechten Fuß nur ein kleines Stück an und setze ihn wieder ab. Die Knie bleiben niedrig, die Arme dürfen locker mitgehen. Bleibe am Platz. Du übst einen gleichmäßigen Rhythmus, ohne möglichst schnell zu werden.'}
];
export function exerciseHelpFor(value){
  return EXERCISE_GUIDES.find(({exercise})=>value&&value.id===exercise.id&&value.title===exercise.title&&value.details===exercise.details)?.explanation||'';
}
function runStep(w,kind,prepared=false){
  const dist=kind==='A'?w.a:w.b;
  if(kind==='B')return step('run',`Intervalle · ${w.reps} × ${w.repM} m · ${km(dist)} km gesamt`,
    `${prepared?'Jetzt ': '1,4 km locker einlaufen; danach kurz Sprunggelenke und Hüfte mobilisieren. Dann '}${w.reps} × ${w.repM} m kontrolliert zügig, dazwischen jeweils ${w.recoveryM} m sehr locker traben (${w.reps-1} Trabpausen); zuletzt ${km(w.coolM/1000)} km locker auslaufen. ${prepared?'Mit dem Einlaufen insgesamt':'Alles zusammen'} ${km(dist)} km. Zügig: Anstrengung ${w.effort}/10, maximal 8/10; kein Sprint und noch nicht das Zieltempo 4:00 min/km erzwingen. Bei längeren Wiederholungen kann der Puls gegen Ende in die persönliche Zone 4 steigen. Bei kurzen Intervallen reagiert der Puls verzögert: keine Pulszahl erzwingen. Einlaufen, Trabpausen und Auslaufen in Zone 1–2 / Sprechtempo. Die Wiederholungen gleichmäßig laufen; bei deutlichem Tempo- oder Technikverlust den schnellen Teil beenden. Bei Müdigkeit dieselbe Strecke locker oder kürzer, bei Beschwerden stoppen.`);
  return step('run',`Dauerlauf · ${km(dist)} km · locker / Zone 2`,
    `Die ${km(dist)} km am Stück locker laufen, ohne geplante Gehpausen. Erste und letzte 0,5 km besonders ruhig; sie sind enthalten. Persönliche Zone 2 als Orientierung, ganze Sätze sprechen können, Anstrengung 3–4/10. Die 5-km-Bestpace ist kein Dauerlauftempo. Zum Vergleich möglichst dieselbe flache Strecke nutzen: Zeit und Durchschnittspuls der ersten 4 km in der Uhr ansehen. Ein schnelleres Tempo bei ähnlichem Puls oder dieselbe Pace mit weniger Anstrengung kann Fortschritt zeigen; Wetter und Tagesform berücksichtigen. Kein wöchentlicher Bestzeitversuch und keine Extrarunde.`);
}
function runSteps(w,kind){
  if(kind==='B'&&TECHNIQUE_WEEKS.has(w.number))return [
    step('run-warmup','Einlaufen · 1,4 km','1,4 km locker einlaufen; sie zählen zur Gesamtdistanz. Danach Sprunggelenke und Hüfte kurz bewegen. Die beiden folgenden Technikübungen dauern zusammen etwa 2–3 Min. Bleibe entspannt und werde dabei nicht müde. Bei Restmüdigkeit, Schmerzen oder wenn die Intervalle heute entfallen, beide Übungen weglassen. Bei Schmerzen die betroffene Belastung stoppen.'),
    ...EXERCISE_GUIDES.map(({exercise})=>({...exercise})),
    runStep(w,kind,true)
  ];
  const out=[runStep(w,kind)];
  if(kind==='A'&&BODY_CHECK_WEEKS.has(w.number))out.push(step('body-check','Beim Laufen: 2 kurze Körper-Checks','Während des lockeren Laufs zweimal für etwa 20 Sek. nachspüren: Sind Schultern und Hände entspannt? Schwingen die Arme bequem mit? Zwischen den Checks ein paar Minuten normal weiterlaufen. Bleibe im Sprechtempo; das ist Teil deiner Strecke und keine zusätzliche Runde.'));
  if(kind==='A'&&PACE_GUESS_WEEKS.has(w.number))out.push(step('pace-guess','Beim Laufen: einmal die Zeit schätzen','Wähle unterwegs einen bekannten, übersichtlichen Abschnitt. Schätze vorab, wie lange du dafür im lockeren Tempo brauchst. Schau erst am Ende auf die Uhr und vergleiche. Bleibe im Sprechtempo und versuche nicht, deine Schätzung zu schlagen. Der Abschnitt gehört zu deiner normalen Strecke.'));
  return out;
}
function pushups(w,sets,light=false,check=false){
  if(check)return step('pushups','Liegestütz-Standortbestimmung + 1 leichter Satz','Nach dem Aufwärmen nur schmerzfrei und erholt prüfen. Wenn die Prüfungsform bestätigt ist und mindestens 5 saubere Bodenwiederholungen gelingen: einmal bis zu 40 Sek. gültige Wiederholungen zählen, bei Technikverlust stoppen. Sonst an derselben erhöhten Auflage wie zu Beginn einen kontrollierten Satz bis höchstens 15 Wiederholungen mit 2 Wiederholungen Reserve machen. Danach 2 Min. Pause und 1 leichter Satz mit 5–8 erhöhten Wiederholungen. Bei Müdigkeit statt Check nur 2 leichte Sätze.');
  return step('pushups',`Liegestütze · ${sets} × ${light?'5–6':'6–8'}`,`Eine stabile erhöhte Handauflage wählen, an der die Wiederholungen sauber möglich sind. Körper gerade halten, kontrolliert absenken und hochdrücken. ${light?'Heute 3–4':'Noch 2–3'} Wiederholungen Reserve lassen. 90 Sek. Satzpause. Wenn einzelne Bodenwiederholungen in bestätigter Prüfungsform ohne Pressen gelingen, den ersten Satz durch 3 einzelne Wiederholungen mit je 45–60 Sek. Pause ersetzen, nicht ergänzen. Kein tägliches Training bis zum Versagen.`);
}
function row(sets,light=false){return step('row',`Kettlebell-Rudern · ${sets} × 8–12 je Seite`,`Freie Hand stabil abstützen, Rücken ruhig halten, kontrolliert ziehen und absenken. 15–30 Sek. Seitenwechsel, danach 90 Sek. Pause. ${light?'3–4':'2–3'} Wiederholungen Reserve. Das Kettlebell-Gewicht ist noch unbekannt: nur eine Last nutzen, mit der 8 saubere Wiederholungen möglich sind. Eine zu schwere Last nicht mit Schwung erzwingen. Bei sicherer Stange gelten die Klimmzug-Hinweise.`);}
function strengthSteps(w,kind){
  const light=kind==='T',reduced=[4,7,8,12].includes(w.number);
  const sets=light?(w.number===3?1:2):kind==='B'?(w.number>=9&&!reduced?3:2):w.sets;
  const out=[step('warmup','Kraft vorbereiten','Schultern, Handgelenke und Hüfte kurz bewegen. Dann je einen sehr leichten Vorbereitungssatz für Liegestütze und Rudern; keine Ermüdung erzeugen.'),pushups(w,sets,light,w.number===12&&kind==='S'),row(sets,light)];
  if(light){out.push(step('core','Rumpf · 2 × 5 je Seite','Dead Bug: in Rückenlage gegenüberliegenden Arm und ein Bein langsam ausstrecken. Rumpf stabil, 45 Sek. Pause. Wenn der Montag die Arme stark belastet hat, heute nur Rumpf und leichte Beweglichkeit; Liegestütze und Rudern auslassen.'));return out;}
  if(kind==='S')out.push(step('squat',`Kniebeuge · ${reduced?1:2} × 8–12`,'Mit Körpergewicht beginnen; eine passende Kettlebell kann vor der Brust gehalten werden. Kontrolliert und schmerzfrei beugen. 60–90 Sek. Pause, 2–3 Wiederholungen Reserve.'),step('hinge',`Kettlebell-Kreuzheben · ${reduced?1:2} × 8–10`,'Gewicht mit beiden Händen halten, Hüfte nach hinten bewegen, Rücken ruhig. Nur mit sicherer Technik und passender Last. 90 Sek. Pause. Bei Muskelkater vor dem nächsten Lauf die Beinsätze reduzieren.'));
  else out.push(step('calves',`Wadenheben · ${reduced?1:2} × 10–15`,'Auf ebener Fläche an etwas Festem halten, Fersen kontrolliert heben und langsam senken. 60 Sek. Pause. Zunächst beidbeinig; erst bei leichter Ausführung einbeinig mit Festhalten.'),step('bridge',`Glute Bridge · ${reduced?1:2} × 10–12`,'Becken aus der Rückenlage kontrolliert heben und senken, ohne Hohlkreuz. 60 Sek. Pause. Nach einem anstrengenden Lauf heute keine schweren Beinübungen ergänzen.'));
  return out;
}
function running(w,code){
  const a=code==='A',sourceDate=a?addDays(w.monday,2):addDays(w.monday,w.number===7?6:5);
  // Stable ID preserves existing flags; the tight January 13 run moves to daylight on Friday.
  const d=a&&w.number===10?'2027-01-15':sourceDate;
  const exceptions={'2027-01-20':['13:15','14:15'],'2027-01-27':['14:15','15:15']};
  const [start,end]=a?(exceptions[d]||['09:30','10:30']):['10:30','12:05'];
  const kind=a?'easy':'interval',dist=a?w.a:w.b;
  return {...common(w,code,sourceDate,start,end),date:d,type:a?'run':'other',runDistanceKm:dist,runKind:kind,
    title:a?`Dauerlauf · ${km(dist)} km`:`Intervalle & Kraft · ${km(dist)} km`,
    durationLabel:`${km(dist)} km${a?'':' + Kraft'}`,zone:a?'Locker / Zone 2':`Intervalle · ${w.effort}/10, Puls nachrangig`,
    focus:a?'Grundlagenausdauer: von 4,0 auf 5,0 km':`${w.reps} × ${w.repM} m; danach Kraft mit Reserve`,
    description:`${km(dist)} km insgesamt, einschließlich Ein- und Auslaufen${a?'.':'; danach das Kraftprogramm.'} Das Zeitfenster ist ein Puffer, keine Laufzeitvorgabe.${d==='2027-01-15'?' Wegen der Uni am Mittwoch auf Freitagvormittag verschoben. Heute wirklich locker bleiben; bis zu den Samstagsintervallen sind ab Trainingsende 24 Stunden frei.':''}`,
    instructions:a?RUN_RULES:COMBINED_RULES,steps:a?runSteps(w,code):[...runSteps(w,code),...strengthSteps(w,'B')]};
}
function strength(w,kind){
  const d=addDays(w.monday,kind==='T'?1:3);
  const exceptions={'2026-11-12':['19:15','20:00'],'2026-12-17':['07:00','07:40'],'2026-12-24':['10:00','10:40'],'2026-12-31':['10:00','10:40']};
  const [start,end]=kind==='T'?['18:15','18:50']:(exceptions[d]||['18:15','19:00']);
  return {...common(w,kind,d,start,end),type:'strength',title:kind==='T'?'Kraft · kurze Technik-Einheit':w.number===12?'Kraft · Liegestütz-Check':'Kraft · Liegestütze, Zugkraft & Beine',durationLabel:kind==='T'?'Kurz und leicht':'Kraft zu Hause',zone:kind==='T'?'Leicht · 3–4 Wiederholungen Reserve':'2–3 Wiederholungen Reserve',focus:kind==='T'?'Zusätzliche saubere Wiederholungen, nicht ausbelasten':'Liegestütze und Zugkraft schrittweise steigern',description:kind==='T'?'Der zusätzliche Krafttag startet klein. Bei Restmüdigkeit vom Uni-Sport nur Rumpf und Beweglichkeit machen.':'Die passende Schwierigkeit wählen; Technik und Kraftreserve sind wichtiger als ein bestimmtes Gewicht.',instructions:STRENGTH_RULES,steps:strengthSteps(w,kind)};
}
function firstDay(w){
  if(w.first==='U')return {...common(w,'U',w.monday,'13:30','15:00'),type:'other',title:'Uni-Sport',durationLabel:'90 Min. laut Kalender',zone:'Nach Unterricht',focus:'Zählt als Trainingstag und Belastung',description:'Am regulären Uni-Sport teilnehmen; keine zusätzliche harte Einheit anhängen.',instructions:'Inhalt und Intensität richten sich nach dem Unterricht. Bei hartem Lauf- oder Sprungtraining den privaten Intervalllauf derselben Woche locker machen. Nach starker Oberkörperbelastung die leichte Dienstagseinheit auslassen oder nur Rumpf trainieren. Der Uni-Sport wird nicht als fest zugesicherte Laufdistanz gerechnet.',steps:[step('uni','Uni-Sport absolvieren','Auf die Vorgaben der Sportlehrkraft achten. Die Belastung bei den nächsten privaten Einheiten berücksichtigen.') ]};
  return {...common(w,'C',w.monday,'17:00','17:25'),type:'cycle',optional:true,title:'Lockere Rolle · optional',durationLabel:'25 Min. locker',zone:'Locker / Zone 1–2',focus:'Zusätzliche Ausdauer ohne Laufbelastung',description:'Kein Uni-Sport eingetragen. Nur bei guter Erholung locker radeln; der Tag darf auch trainingsfrei bleiben.',instructions:SAFETY+' '+TIME,steps:[step('cycle','Locker radeln · 25 Min.','Zu Beginn und am Ende besonders leicht treten, dazwischen entspannt im Sprechtempo. Keine Intervalle. Diese Einheit ersetzt keinen der zwei festen Läufe.') ]};
}
const START={id:'tpab-2026-11-08-start',date:'2026-11-08',startTime:'10:30',endTime:'10:50',sessionCode:'START',optional:true,weekNumber:0,weekGoal:'Freiwillig die Kraftübungen kennenlernen; regulärer Start am Montag.',title:'Technik kennenlernen · freiwillig',type:'mobility',durationMinutes:20,durationLabel:'Leichter Einstieg',zone:'Sehr locker',focus:'Passende Liegestütz-Auflage und Kettlebell-Last finden',description:'Kein Lauf und kein Leistungstest. Vor dem Uni-Sport am Montag bewusst leicht bleiben.',instructions:SAFETY,steps:[step('warmup','Locker mobilisieren','Schultern, Hüfte und Handgelenke ohne kräftiges Dehnen bewegen.'),step('pushups','Erhöhte Liegestütze · 1 × 5','Stabile Handauflage wählen, an der 5 saubere Wiederholungen sehr leicht gelingen. Nicht bis zum Versagen.'),step('squat','Kniebeuge · 1 × 8','Kontrolliert mit Körpergewicht, ohne Zusatzlast.'),step('row','Rudertechnik prüfen','Nur mit passender Last ein paar sehr leichte Kettlebell-Ruderzüge je Seite. Keine schweren Probewiederholungen erzwingen.')]};
function restDay(d){const w=RUN_SCHEDULE.find(w=>w.monday===monday(d));return {id:`tpab-${d}-rest`,date:d,startTime:'',endTime:'',sessionCode:'REST',optional:false,weekNumber:w?.number??0,weekGoal:w?.goal??START.weekGoal,title:'Ruhetag',type:'rest',durationMinutes:0,durationLabel:'Trainingsfrei',zone:'',focus:'Erholen und Kraft sammeln.',description:d<'2026-11-08'?'Vor dem Trainingsstart ist kein zusätzliches Training vorgesehen.':'Heute kein geplantes Training. Schlaf, ausreichend Essen und Erholung gehören zum Aufbau.',instructions:'',steps:[]};}
function includeRestDays(workouts){
  const occupied=new Set(workouts.map(w=>w.date)),ids=new Set(workouts.map(w=>w.id));
  const added=days(PLAN_START,PLAN_END).filter(d=>!occupied.has(d)).map(d=>{
    const w=restDay(d),base=w.id;for(let n=2;ids.has(w.id);n++)w.id=base+'-'+n;ids.add(w.id);return w;
  });
  return added.length?[...workouts,...added].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)):workouts;
}
// December review is an overlay: all earlier published workout descriptions and
// identities remain byte-for-byte equivalent after normalization.
export const HILL_SESSIONS={
  '2026-12-19':4,
  '2027-01-02':5,
  '2027-01-16':6
};
const PULL_RULES='Klimmzugstange und Band sind vorhanden. Donnerstag ist der Haupttermin; am Wochenende nach dem Lauf leichter trainieren. Zwischen Donnerstagabend und Samstagvormittag liegen teils nur etwa 40 Stunden: Bei Restmüdigkeit den Zugteil auslassen, nicht nachholen. Dienstag bleibt leichtes Rudern/Rumpf, kein dritter Klimmzugtag. Zuerst 3 bis 5 saubere Wiederholungen aufbauen. Erst nach zweimal gut vertragenen Sätzen mit 5 Wiederholungen und Reserve den vorgesehenen dritten Donnerstagssatz nutzen; weniger Bandhilfe erst später, falls verfügbar. Nie zugleich Sätze und Schwierigkeit erhöhen. Keine zusätzlichen schweren Negativsätze oder Hänge bis zum Versagen. Bandzustand, Befestigung und Stangenhalt vor jeder Einheit prüfen; sicher ein- und aussteigen, nicht hochspringen.';
const PULL_TECHNIQUE='Körper ruhig halten, ohne Schwung hochziehen und 2–3 Sek. kontrolliert absenken. Im schmerzfreien vollen Bewegungsumfang arbeiten; Griffart und Zählweise der Prüfung mit der Sportlehrkraft bestätigen. Das Band so verwenden, dass alle Wiederholungen sauber gelingen. Falls 3 Wiederholungen mit Reserve noch nicht klappen, 1–2 saubere Wiederholungen oder leichte Fußhilfe auf einer stabilen niedrigen Auflage nutzen; nicht bis zum Versagen ziehen.';
const HILL_RULES='Berganläufe ersetzen die langen Intervalle. Nur eine private Tempoeinheit pro Woche; nach hartem Uni-Laufen oder Sprüngen heute locker laufen. Gleichmäßige, mäßige Steigung (etwa 3–6 %), Tageslicht und griffiger, einsehbarer Untergrund. Keine maximalen Sprints und keine Sprints bergab. 40 m vorher mit festen Start-/Zielpunkten markieren. Die 0,20 km Geh-Erholung enthalten den Rückweg und einen sicheren flachen Umweg bis zum Start. Erst vollständig erholt starten; bei Bedarf länger gehen oder stehen und die Uhr pausieren. Die Gesamtdistanz enthält alle Gehpausen. Ohne geeigneten Hügel dieselbe Anzahl kontrollierter 0,04-km-Steigerungen auf sicherer flacher Strecke mit je 0,20 km Gehen. Bei Beschwerden oder Erschöpfung keinen schnellen Teil machen. Bei Glätte/Dunkelheit lockere Rolle oder Pause. Keine weiteren Intervalle anhängen.';
const HILL_WEEK_GOALS={
  6:'4,4 km locker + 4 × 0,04 km kontrolliert bergauf statt langer Intervalle. Bandklimmzüge mit Reserve kennenlernen.',
  8:'4,4 km locker + bis zu 5 × 0,04 km bergauf. Nur nach guter Verträglichkeit steigern, sonst 4 Wiederholungen.',
  10:'4,8 km locker am Freitagvormittag; Samstag bis zu 6 × 0,04 km bergauf. Nur erholt steigern, sonst den letzten gut vertragenen Umfang wiederholen.'
};
function decemberStrength(workout){
  const main=workout.sessionCode==='S';
  const third=main&&['2027-01-07','2027-01-14','2027-01-21'].includes(workout.date);
  const old=workout.steps, warmIndex=old.findIndex(s=>s.id==='warmup');
  const warm=step('warmup','Kraft vorbereiten','Schultern, Handgelenke und Hüfte kurz bewegen. Stange und Band prüfen. Einen sehr leichten Vorbereitungssatz mit Band und einen für die Liegestütze machen, ohne Ermüdung. Sicher auf einer stabilen niedrigen Auflage einsteigen.');
  // Keep the legacy pulling-block ID: old tabs must retain inert row flags.
  const pull=step('row',`Bandklimmzüge · ${third?'2–3':'2'} × 3–5`,
    `${main?'Etwa 2':'Heute 3–4'} saubere Wiederholungen Reserve lassen. 2 Min. Satzpause, bei Bedarf bis 3 Min. ${third?'Den dritten Satz nur ergänzen, wenn zweimal alle Sätze mit 5 sauberen Wiederholungen und Reserve gut vertragen wurden; sonst bei 2 Sätzen bleiben. ':''}${!main?'Nach dem Lauf bewusst leicht bleiben; bei Restmüdigkeit vom Donnerstag den Zugteil auslassen. ' : ''}${PULL_TECHNIQUE}`);
  const scapula=step('scapula','Schulterblattzüge · 1 × 4–6','Leichte Vorbereitung, kein zusätzlicher schwerer Satz: mit Band oder Füßen auf einer stabilen niedrigen Auflage entlasten. Arme lang lassen und den Körper nur durch sanftes Senken der Schulterblätter wenig anheben, dann kontrolliert lösen. Kein Schwung, nicht bis zur Ermüdung. Bei unsicherer Ausführung oder Beschwerden auslassen.');
  const push=old.find(s=>s.id==='pushups');
  const remaining=old.slice(warmIndex+1).filter(s=>!['row','pushups'].includes(s.id));
  return [...old.slice(0,warmIndex),warm,...(main?[scapula]:[]),pull,push,...remaining];
}
function decemberReview(workout){
  if(workout.date<TRAINING_UPDATE_FROM)return workout;
  let updated={...workout};
  if(HILL_WEEK_GOALS[workout.weekNumber])updated.weekGoal=HILL_WEEK_GOALS[workout.weekNumber];
  if(workout.sessionCode==='T'){
    updated.instructions=STRENGTH_RULES.replace(BAR,PULL_RULES);
    return updated;
  }
  if(!['S','B'].includes(workout.sessionCode))return updated;
  updated.steps=decemberStrength(workout);
  if(workout.sessionCode==='S'){
    updated.title=workout.weekNumber===12?'Kraft · Klimmzüge & Liegestütz-Check':'Kraft · Klimmzüge, Liegestütze & Beine';
    updated.focus='Bandklimmzüge zuerst; danach Liegestütze und Beine mit Reserve';
    updated.instructions=[PULL_RULES,'Liegestütze und Beine: bisherige Wiederholungsbereiche nutzen; erst nach zweimal sauberer Ausführung die Schwierigkeit erhöhen. Die bestätigte Liegestütz-Prüfungsform beibehalten.',SAFETY,TIME].join('\n\n');
    return updated;
  }
  updated.focus=workout.focus.replace('danach Kraft mit Reserve','danach leichte Bandklimmzüge und Kraft');
  updated.instructions=[EASY,QUALITY,'Alle angegebenen Laufkilometer enthalten Einlaufen, Trabpausen und Auslaufen. Bei Glätte oder fehlendem Tageslicht lockere Rolle oder Pause.',PULL_RULES,SAFETY].join('\n\n');
  const reps=HILL_SESSIONS[workout.date];
  if(!reps)return updated;
  const totalMeters=1500+reps*(40+200)+1000;
  const totalKm=(totalMeters/1000).toFixed(2).replace('.',',');
  const progression=reps===4?'Heute den neuen Reiz kennenlernen; die ersten beiden Anläufe besonders zurückhaltend beginnen.':`Auf ${reps} Wiederholungen nur steigern, wenn der vorige Bergtermin und der Folgetag gut vertragen wurden; sonst den letzten gut vertragenen Umfang (zunächst 4) wiederholen und übrige Wiederholungen auf der Uhr überspringen.`;
  const warm=step('run-warmup','Einlaufen · 1,50 km','1,50 km locker im Sprechtempo einlaufen. Danach Sprunggelenke und Hüfte kurz bewegen. Vorhandene Technikübungen bleiben leicht; bei Restmüdigkeit, Schmerzen oder wenn die Intervalle heute entfallen, weglassen.');
  const run=step('run',`Berganläufe · ${reps} × 0,04 km`,`${reps} × 0,04 km (40 m) kontrolliert bergauf beschleunigen, Anstrengung 7–8/10, kein maximaler Sprint. Nach jedem Anlauf 0,20 km langsam gehen (${reps} Erholungswege, auch nach dem letzten Anlauf). Den Rückweg und einen sicheren flachen Umweg bis zum Start gehen, nicht bergab sprinten. Erst gut erholt wieder starten; bei Bedarf länger gehen oder stehen und die Uhr pausieren. ${progression} Nur die Anzahl steigern, nicht zugleich Strecke und Tempo. Bei Tempo- oder Technikverlust den schnellen Teil beenden. Ohne geeigneten Hügel dieselbe Anzahl kontrollierter 0,04-km-Steigerungen auf sicherer flacher Strecke mit je 0,20 km Gehen; vor dem Start entscheiden.`);
  const cool=step('run-cooldown','Auslaufen · 1,00 km','1,00 km sehr locker im Sprechtempo auslaufen. Nach Beschwerden stoppen statt weiterlaufen. Anschließend kurz trinken und nur bei guter Erholung den leichten Kraftteil machen.');
  const technique=workout.steps.filter(s=>['knee-march','quick-feet'].includes(s.id));
  const strength=updated.steps.slice(updated.steps.findIndex(s=>s.id==='warmup'));
  return {...updated,title:`Berganläufe & Kraft · ${reps} × 0,04 km`,runDistanceKm:totalMeters/1000,
    durationLabel:`${totalKm} km inkl. Gehpausen + Kraft`,zone:'Berganläufe · 7–8/10, vollständige Erholung',
    focus:`${reps} × 0,04 km bergauf statt langer Intervalle; danach leichte Bandklimmzüge`,
    description:`1,50 km einlaufen, bis zu ${reps} × 0,04 km bergauf mit je 0,20 km Geh-Erholung, auch nach dem letzten Anlauf, dann 1,00 km auslaufen. Insgesamt ${totalKm} km inkl. Gehpausen; danach leichte Kraft. Erholung bei Bedarf verlängern. Das bestehende Zeitfenster bleibt ein Puffer.`,
    instructions:[HILL_RULES,PULL_RULES,SAFETY].join('\n\n'),
    steps:[warm,...technique,run,cool,...strength]};
}
export const TRAINING_PLAN={schemaVersion:1,revision:PLAN_REVISION,id:PLAN_ID,title:'Dein Plan bis Januar',description:'Zwei feste Läufe und zwei Krafttermine. Ab 11. Dezember: Bandklimmzüge; an drei Terminen kurze Berganläufe statt langer Intervalle. Leichte Zusatztermine und höchstens fünf Sporttage einschließlich Uni-Sport bleiben erhalten.',goalSummary:'Ziel Juli 2027: 8 Klimmzüge · 28 Liegestütze in 40 Sek. · 2 km in 8:00 Min.',demo:false,workouts:includeRestDays([START,...RUN_SCHEDULE.flatMap(w=>[firstDay(w),...(w.extra?[strength(w,'T')]:[]),running(w,'A'),strength(w,'S'),running(w,'B')])]).map(decemberReview)};

// Fingerprints of the normalized, shipped 3.3 plan, not of the user's local data.
const LEGACY={"tpab-2026-11-02-rest":"c62kw6","tpab-2026-11-03-rest":"1kn8tlk","tpab-2026-11-04-rest":"15hnije","tpab-2026-11-05-rest":"1e7r8c8","tpab-2026-11-06-rest":"u04xoe","tpab-2026-11-07-rest":"kbbm4w","tpab-2026-11-08-start":"13zq5ba","tpab-2026-11-09-u":"1ima56a","tpab-2026-11-10-rest":"6zdy56","tpab-2026-11-11-a":"12l66xp","tpab-2026-11-12-rest":"1r73c0m","tpab-2026-11-13-rest":"eo3ixc","tpab-2026-11-14-b":"oy1r46","tpab-2026-11-15-rest":"1v80wg0","tpab-2026-11-16-u":"6xgtas","tpab-2026-11-17-rest":"jml2gk","tpab-2026-11-18-a":"1gnrvg1","tpab-2026-11-19-rest":"1it7a90","tpab-2026-11-20-rest":"tox4ow","tpab-2026-11-21-b":"190r0jk","tpab-2026-11-22-rest":"572ucc","tpab-2026-11-23-c":"19pnpz4","tpab-2026-11-24-rest":"u9uqhh","tpab-2026-11-25-a":"1k9t43z","tpab-2026-11-26-rest":"1496crl","tpab-2026-11-27-rest":"6d4397","tpab-2026-11-28-b":"6qqvyj","tpab-2026-11-29-rest":"q0wke3","tpab-2026-11-30-u":"181025k","tpab-2026-12-01-rest":"ck3l5q","tpab-2026-12-02-a":"1e004rr","tpab-2026-12-03-rest":"ric0jy","tpab-2026-12-04-rest":"1zwkjc","tpab-2026-12-05-b":"1cpmq0m","tpab-2026-12-06-rest":"1blhws","tpab-2026-12-07-u":"lctxnu","tpab-2026-12-08-rest":"19solcc","tpab-2026-12-09-a":"jlgvk8","tpab-2026-12-10-rest":"6ruar6","tpab-2026-12-11-rest":"1ggsbrk","tpab-2026-12-12-b":"hst84","tpab-2026-12-13-rest":"rx5kd4","tpab-2026-12-14-u":"1pg5cff","tpab-2026-12-15-rest":"ertz41","tpab-2026-12-16-a":"fqe9qb","tpab-2026-12-17-rest":"fw6fmh","tpab-2026-12-18-rest":"1dxwud3","tpab-2026-12-19-b":"3gpbxp","tpab-2026-12-20-rest":"1e9yzrd","tpab-2026-12-21-u":"1o1s1rd","tpab-2026-12-22-rest":"185vfep","tpab-2026-12-23-a":"15a9a58","tpab-2026-12-24-rest":"wsdsp9","tpab-2026-12-25-rest":"fjx3s7","tpab-2026-12-26-rest":"17xk3k9","tpab-2026-12-27-b":"mh8hc2","tpab-2026-12-28-c":"1sqhri1","tpab-2026-12-29-rest":"1l48jqh","tpab-2026-12-30-a":"osfw46","tpab-2026-12-31-rest":"1d9ol3n","tpab-2027-01-01-rest":"qvj1ez","tpab-2027-01-02-b":"1leap59","tpab-2027-01-03-rest":"fm90vv","tpab-2027-01-04-u":"1p49bl6","tpab-2027-01-05-rest":"3vsyj2","tpab-2027-01-06-a":"1r0n0na","tpab-2027-01-07-rest":"194lm0u","tpab-2027-01-08-rest":"1dsg8pw","tpab-2027-01-09-b":"1jlj3oz","tpab-2027-01-10-rest":"apo7by","tpab-2027-01-11-c":"1oum1ep","tpab-2027-01-12-rest":"3ux2j8","tpab-2027-01-13-a":"1wbepa","tpab-2027-01-14-rest":"859gow","tpab-2027-01-15-rest":"1uqts06","tpab-2027-01-16-b":"18lr0a5","tpab-2027-01-17-rest":"snlb4e","tpab-2027-01-18-u":"1xrz5ai","tpab-2027-01-19-rest":"etgag4","tpab-2027-01-20-a":"ucytj2","tpab-2027-01-21-rest":"10tkfni","tpab-2027-01-22-rest":"sjb184","tpab-2027-01-23-b":"4gpf4s","tpab-2027-01-24-rest":"f91d2w","tpab-2027-01-25-u":"5zdzja","tpab-2027-01-26-rest":"1ocq0qq","tpab-2027-01-27-a":"j2tmvl","tpab-2027-01-28-rest":"1c97tie","tpab-2027-01-29-rest":"1jch9pc","tpab-2027-01-30-b":"18ux6f8","tpab-2027-01-31-rest":"u2vrhq"};
const LEGACY_V34={"tpab-2026-11-02-rest":"108i0tk","tpab-2026-11-03-rest":"164zvpi","tpab-2026-11-04-rest":"3oxjjg","tpab-2026-11-05-rest":"1m7jnl2","tpab-2026-11-06-rest":"919u28","tpab-2026-11-07-rest":"113baj2","tpab-2026-11-08-start":"o06ihg","tpab-2026-11-09-u":"xmxrpx","tpab-2026-11-10-rest":"qwl280","tpab-2026-11-11-a":"cp5zka","tpab-2026-11-12-s":"mm1bvd","tpab-2026-11-13-rest":"7gfq0u","tpab-2026-11-14-b":"fz0e5y","tpab-2026-11-15-rest":"1le5gr2","tpab-2026-11-16-u":"jlozyo","tpab-2026-11-17-rest":"n00o8f","tpab-2026-11-18-a":"1nudhsv","tpab-2026-11-19-s":"1du9gzj","tpab-2026-11-20-rest":"invwk3","tpab-2026-11-21-b":"1dva45z","tpab-2026-11-22-rest":"rp5x1j","tpab-2026-11-23-c":"1xaqmol","tpab-2026-11-24-t":"j7zdoi","tpab-2026-11-25-a":"1r3xcoq","tpab-2026-11-26-s":"10jomr8","tpab-2026-11-27-rest":"1yd97xm","tpab-2026-11-28-b":"37mmle","tpab-2026-11-29-rest":"19bcdre","tpab-2026-11-30-u":"1jdis5j","tpab-2026-12-01-rest":"502q5s","tpab-2026-12-02-a":"2byj3k","tpab-2026-12-03-s":"vh399k","tpab-2026-12-04-rest":"1qd1wjy","tpab-2026-12-05-b":"1mzh0mc","tpab-2026-12-06-rest":"1bi2oma","tpab-2026-12-07-u":"oevneu","tpab-2026-12-08-t":"1olgm07","tpab-2026-12-09-a":"icihv3","tpab-2026-12-10-s":"ambrvt","tpab-2026-12-11-rest":"nycoir","tpab-2026-12-12-b":"ghtsw9","tpab-2026-12-13-rest":"27nrx7","tpab-2026-12-14-u":"be46ov","tpab-2026-12-15-t":"k2sm6i","tpab-2026-12-16-a":"1btoq02","tpab-2026-12-17-s":"1pj2j7s","tpab-2026-12-18-rest":"7fdly","tpab-2026-12-19-b":"2bpml8","tpab-2026-12-20-rest":"1suhxvw","tpab-2026-12-21-u":"p4j101","tpab-2026-12-22-rest":"f3galu","tpab-2026-12-23-a":"1ov3zgk","tpab-2026-12-24-s":"tgz8ay","tpab-2026-12-25-rest":"1ytlhxo","tpab-2026-12-26-rest":"1rqpfy2","tpab-2026-12-27-b":"cgka7m","tpab-2026-12-28-c":"izesja","tpab-2026-12-29-rest":"1dcb19l","tpab-2026-12-30-a":"f140mn","tpab-2026-12-31-s":"2ff0rh","tpab-2027-01-01-rest":"c8ywdr","tpab-2027-01-02-b":"m1pon3","tpab-2027-01-03-rest":"171g333","tpab-2027-01-04-u":"1c3xh8t","tpab-2027-01-05-t":"1vzqc0s","tpab-2027-01-06-a":"avneig","tpab-2027-01-07-s":"brph1q","tpab-2027-01-08-rest":"1m2p7ww","tpab-2027-01-09-b":"s20fv8","tpab-2027-01-10-rest":"1mdkreu","tpab-2027-01-11-c":"1wb9e0f","tpab-2027-01-12-t":"1nftd3u","tpab-2027-01-13-a":"tlz7ra","tpab-2027-01-14-s":"dtetqu","tpab-2027-01-15-rest":"17oynre","tpab-2027-01-16-b":"ujv536","tpab-2027-01-17-rest":"k42vlu","tpab-2027-01-18-u":"1v1x0wv","tpab-2027-01-19-t":"6lu3g4","tpab-2027-01-20-a":"xaai8n","tpab-2027-01-21-s":"12om5l0","tpab-2027-01-22-rest":"tr7gzw","tpab-2027-01-23-b":"r5oyst","tpab-2027-01-24-rest":"hdxebk","tpab-2027-01-25-u":"1ckb49k","tpab-2027-01-26-rest":"1nhgu6h","tpab-2027-01-27-a":"dblzi","tpab-2027-01-28-s":"1n629lw","tpab-2027-01-29-rest":"cux53j","tpab-2027-01-30-b":"kblbi0","tpab-2027-01-31-rest":"9hr72d"};
// Exact normalized entries shipped in 3.5; personal data is never fingerprinted into this list.
const LEGACY_V35={"tpab-2026-11-02-rest":"108i0tk","tpab-2026-11-03-rest":"164zvpi","tpab-2026-11-04-rest":"3oxjjg","tpab-2026-11-05-rest":"1m7jnl2","tpab-2026-11-06-rest":"919u28","tpab-2026-11-07-rest":"113baj2","tpab-2026-11-08-start":"o06ihg","tpab-2026-11-09-u":"58vzmb","tpab-2026-11-10-rest":"lvk1ie","tpab-2026-11-11-a":"1wyxbrk","tpab-2026-11-12-s":"1tqnr4v","tpab-2026-11-13-rest":"8wa3j4","tpab-2026-11-14-b":"lmq1pa","tpab-2026-11-15-rest":"1es0uk0","tpab-2026-11-16-u":"1ss3esz","tpab-2026-11-17-rest":"ilz59g","tpab-2026-11-18-a":"194hv78","tpab-2026-11-19-s":"63foqo","tpab-2026-11-20-rest":"1mppkpc","tpab-2026-11-21-b":"12vr6un","tpab-2026-11-22-rest":"10jfobw","tpab-2026-11-23-c":"aebsil","tpab-2026-11-24-t":"fmlb6a","tpab-2026-11-25-a":"1t29ug6","tpab-2026-11-26-s":"1vunv7k","tpab-2026-11-27-rest":"161zh9q","tpab-2026-11-28-b":"hxqr83","tpab-2026-11-29-rest":"1j9cm3y","tpab-2026-11-30-u":"1tofkcp","tpab-2026-12-01-rest":"1kzrcz0","tpab-2026-12-02-a":"3gw536","tpab-2026-12-03-s":"rkh9w6","tpab-2026-12-04-rest":"1i2zs8a","tpab-2026-12-05-b":"2xkxwc","tpab-2026-12-06-rest":"2eqlva","tpab-2026-12-07-u":"1i1u73j","tpab-2026-12-08-t":"19seukg","tpab-2026-12-09-a":"1y73ir6","tpab-2026-12-10-s":"1qqufb8","tpab-2026-12-11-rest":"1jahh92","tpab-2026-12-12-b":"195u08v","tpab-2026-12-13-rest":"qk5s6m","tpab-2026-12-14-u":"69tv5j","tpab-2026-12-15-t":"i4292u","tpab-2026-12-16-a":"z0sfcu","tpab-2026-12-17-s":"10hu8","tpab-2026-12-18-rest":"xik35y","tpab-2026-12-19-b":"59y5tr","tpab-2026-12-20-rest":"1vyqxx8","tpab-2026-12-21-u":"1517ux4","tpab-2026-12-22-rest":"1bfdn43","tpab-2026-12-23-a":"7uulcv","tpab-2026-12-24-s":"g5z6eh","tpab-2026-12-25-rest":"1b33xd5","tpab-2026-12-26-rest":"101gd9n","tpab-2026-12-27-b":"hxzrxr","tpab-2026-12-28-c":"1mv9ul8","tpab-2026-12-29-rest":"wnpzxt","tpab-2026-12-30-a":"16dpdvt","tpab-2026-12-31-s":"1u2wnqt","tpab-2027-01-01-rest":"zic65z","tpab-2027-01-02-b":"12o37eq","tpab-2027-01-03-rest":"1svlrxj","tpab-2027-01-04-u":"1uqb7mi","tpab-2027-01-05-t":"g7py0v","tpab-2027-01-06-a":"1w18fij","tpab-2027-01-07-s":"1opcset","tpab-2027-01-08-rest":"ractbh","tpab-2027-01-09-b":"vlpydd","tpab-2027-01-10-rest":"es0atr","tpab-2027-01-11-c":"elshhw","tpab-2027-01-12-t":"rw1e3l","tpab-2027-01-13-rest":"14ix0bf","tpab-2027-01-14-s":"bxji0j","tpab-2027-01-13-a":"13qo9rp","tpab-2027-01-16-b":"u01iev","tpab-2027-01-17-rest":"11jvqir","tpab-2027-01-18-u":"1x9qo56","tpab-2027-01-19-t":"72kwwp","tpab-2027-01-20-a":"1d1ubl4","tpab-2027-01-21-s":"hpq4jd","tpab-2027-01-22-rest":"1x55k7z","tpab-2027-01-23-b":"107ggp0","tpab-2027-01-24-rest":"9ke48b","tpab-2027-01-25-u":"17nnhvj","tpab-2027-01-26-rest":"ec9sa4","tpab-2027-01-27-a":"wj3x9f","tpab-2027-01-28-s":"ejmwwf","tpab-2027-01-29-rest":"1cmwa2y","tpab-2027-01-30-b":"evy4a3","tpab-2027-01-31-rest":"fos8go"};
// Exact normalized revision 4 entries captured from published v3.7.0 (80d8ab0).
const LEGACY_V37={"tpab-2026-11-02-rest":"108i0tk","tpab-2026-11-03-rest":"164zvpi","tpab-2026-11-04-rest":"3oxjjg","tpab-2026-11-05-rest":"1m7jnl2","tpab-2026-11-06-rest":"919u28","tpab-2026-11-07-rest":"113baj2","tpab-2026-11-08-start":"o06ihg","tpab-2026-11-09-u":"58vzmb","tpab-2026-11-10-rest":"lvk1ie","tpab-2026-11-11-a":"13br460","tpab-2026-11-12-s":"1tqnr4v","tpab-2026-11-13-rest":"8wa3j4","tpab-2026-11-14-b":"t5irn5","tpab-2026-11-15-rest":"1es0uk0","tpab-2026-11-16-u":"1ss3esz","tpab-2026-11-17-rest":"ilz59g","tpab-2026-11-18-a":"194hv78","tpab-2026-11-19-s":"63foqo","tpab-2026-11-20-rest":"1mppkpc","tpab-2026-11-21-b":"12vr6un","tpab-2026-11-22-rest":"10jfobw","tpab-2026-11-23-c":"aebsil","tpab-2026-11-24-t":"fmlb6a","tpab-2026-11-25-a":"6lpdoi","tpab-2026-11-26-s":"1vunv7k","tpab-2026-11-27-rest":"161zh9q","tpab-2026-11-28-b":"qi9oic","tpab-2026-11-29-rest":"1j9cm3y","tpab-2026-11-30-u":"1tofkcp","tpab-2026-12-01-rest":"1kzrcz0","tpab-2026-12-02-a":"3gw536","tpab-2026-12-03-s":"rkh9w6","tpab-2026-12-04-rest":"1i2zs8a","tpab-2026-12-05-b":"2xkxwc","tpab-2026-12-06-rest":"2eqlva","tpab-2026-12-07-u":"1i1u73j","tpab-2026-12-08-t":"19seukg","tpab-2026-12-09-a":"9ayk7o","tpab-2026-12-10-s":"1qqufb8","tpab-2026-12-11-rest":"1jahh92","tpab-2026-12-12-b":"1q3vb7g","tpab-2026-12-13-rest":"qk5s6m","tpab-2026-12-14-u":"69tv5j","tpab-2026-12-15-t":"i4292u","tpab-2026-12-16-a":"x01kt6","tpab-2026-12-17-s":"10hu8","tpab-2026-12-18-rest":"xik35y","tpab-2026-12-19-b":"59y5tr","tpab-2026-12-20-rest":"1vyqxx8","tpab-2026-12-21-u":"1517ux4","tpab-2026-12-22-rest":"1bfdn43","tpab-2026-12-23-a":"7uulcv","tpab-2026-12-24-s":"g5z6eh","tpab-2026-12-25-rest":"1b33xd5","tpab-2026-12-26-rest":"101gd9n","tpab-2026-12-27-b":"hxzrxr","tpab-2026-12-28-c":"1mv9ul8","tpab-2026-12-29-rest":"wnpzxt","tpab-2026-12-30-a":"rfvtf5","tpab-2026-12-31-s":"1u2wnqt","tpab-2027-01-01-rest":"zic65z","tpab-2027-01-02-b":"17isa41","tpab-2027-01-03-rest":"1svlrxj","tpab-2027-01-04-u":"1uqb7mi","tpab-2027-01-05-t":"g7py0v","tpab-2027-01-06-a":"vunozn","tpab-2027-01-07-s":"1opcset","tpab-2027-01-08-rest":"ractbh","tpab-2027-01-09-b":"vlpydd","tpab-2027-01-10-rest":"es0atr","tpab-2027-01-11-c":"elshhw","tpab-2027-01-12-t":"rw1e3l","tpab-2027-01-13-rest":"14ix0bf","tpab-2027-01-14-s":"bxji0j","tpab-2027-01-13-a":"13qo9rp","tpab-2027-01-16-b":"73j2mq","tpab-2027-01-17-rest":"11jvqir","tpab-2027-01-18-u":"1x9qo56","tpab-2027-01-19-t":"72kwwp","tpab-2027-01-20-a":"p5e69y","tpab-2027-01-21-s":"hpq4jd","tpab-2027-01-22-rest":"1x55k7z","tpab-2027-01-23-b":"107ggp0","tpab-2027-01-24-rest":"9ke48b","tpab-2027-01-25-u":"17nnhvj","tpab-2027-01-26-rest":"ec9sa4","tpab-2027-01-27-a":"wj3x9f","tpab-2027-01-28-s":"ejmwwf","tpab-2027-01-29-rest":"1cmwa2y","tpab-2027-01-30-b":"d10hze","tpab-2027-01-31-rest":"fos8go"};
// Only these three unchanged hill entries from published 3.8.1 may be replaced in revision 5.
const LEGACY_V381_HILLS={'tpab-2026-12-19-b':'7kr82b','tpab-2027-01-02-b':'1hhg56z','tpab-2027-01-16-b':'8x4v8a'};
function fingerprint(w){let h=2166136261;for(const c of JSON.stringify(w))h=Math.imul(h^c.charCodeAt(0),16777619);return(h>>>0).toString(36);}
const REVISED=normalizePlan(TRAINING_PLAN);
const isShipped=w=>[LEGACY[w.id],LEGACY_V34[w.id]].includes(fingerprint(w));
const revisedById=new Map(REVISED.workouts.map(w=>[w.id,w]));
const shippedDescriptions=new Set([
  'Drei Trainingstage pro Woche. Uni-Sport zählt mit. Wochenplan vom 2. November 2026 bis 31. Januar 2027; Training ab 8. November.',
  'Zwei feste Läufe, zwei bis drei Krafteinheiten. Zunächst vier, später bis zu fünf Sporttage einschließlich Uni-Sport. Wochenweise bis 31. Januar 2027.',
  'Jede Woche ein lockerer Lauf von 4 auf 5 km und ein Intervalltraining; zwei feste Krafteinheiten, teilweise ein leichter Zusatztermin. Höchstens fünf Sporttage einschließlich Uni-Sport.'
]);
// Completed days, history and personal edits are never silently rewritten.
// The app supplies its local date, so a late update also preserves past open days.
export function updateClientPlanState(state,effectiveFrom=TRAINING_UPDATE_FROM){
  if(state?.plan?.id!==PLAN_ID)return state;
  const revision=state.plan.revision||0;
  // A newer/unchanged plan may include intentional deletions; never fill it from an older app.
  if(revision>=PLAN_REVISION)return state;
  let cutoff=TRAINING_UPDATE_FROM;
  try{const valid=addDays(effectiveFrom,0);if(valid>cutoff)cutoff=valid;}catch{/* Invalid dates cannot bypass the release boundary. */}
  const description=shippedDescriptions.has(state.plan.description)?TRAINING_PLAN.description:state.plan.description;
  if(revision>=5){
    // Revision 5 may deliberately retain older prescriptions. Only migrate the
    // exact three shipped timed hills, keeping every other entry and all flags.
    const workouts=state.plan.workouts.map(w=>{
      const replacement=revisedById.get(w.id);
      if(w.date<cutoff||state.progress?.[w.id]?.done||LEGACY_V381_HILLS[w.id]!==fingerprint(w)||!replacement||replacement.date!==w.date)return w;
      return structuredClone(replacement);
    });
    return {...state,plan:{...state.plan,revision:PLAN_REVISION,workouts}};
  }
  if(revision>=3){
    // 3.5 already has the complete schedule. Only enrich existing, unchanged future
    // entries. Keep deleted/moved entries, added sessions and all progress exactly.
    const workouts=state.plan.workouts.map(w=>{
      const replacement=revisedById.get(w.id);
      if(w.date<cutoff||state.progress?.[w.id]?.done||![LEGACY_V35[w.id],LEGACY_V37[w.id],LEGACY_V381_HILLS[w.id]].includes(fingerprint(w))||!replacement||replacement.date!==w.date)return w;
      return fingerprint(replacement)===fingerprint(w)?w:structuredClone(replacement);
    });
    return {...state,plan:{...state.plan,revision:PLAN_REVISION,description,workouts}};
  }
  // Earlier releases contained fewer scheduled days. Preserve their original
  // history while completing only the future schedule from the shipped template.
  const old=state.plan.workouts,progress={...(state.progress||{})};
  const protectedEntries=old.filter(w=>w.date<cutoff||state.progress?.[w.id]?.done||!isShipped(w));
  const protectedIds=new Set(protectedEntries.map(w=>w.id)),protectedDates=new Set(protectedEntries.map(w=>w.date));
  const additions=REVISED.workouts.filter(w=>w.date>=cutoff&&!protectedIds.has(w.id)&&!protectedDates.has(w.date)).map(w=>structuredClone(w));
  for(const w of additions){
    const previous=old.find(o=>o.date===w.date&&isShipped(o));
    if(previous&&previous.id!==w.id&&state.progress?.[previous.id]?.note&&!progress[w.id])progress[w.id]={done:false,steps:{},completedAt:null,note:state.progress[previous.id].note};
  }
  // Do not re-add a source date when its original workout was deliberately moved.
  const movedSourceDates=new Set(protectedEntries.flatMap(w=>{const base=REVISED.workouts.find(r=>r.id===w.id);return base&&base.date!==w.date?[base.date]:[];}));
  const workouts=includeRestDays([...protectedEntries,...additions.filter(w=>!movedSourceDates.has(w.date))]).sort((a,b)=>a.date.localeCompare(b.date)||(a.startTime||'').localeCompare(b.startTime||'')||a.id.localeCompare(b.id));
  return {...state,plan:{...state.plan,revision:PLAN_REVISION,description,workouts},progress};
}
