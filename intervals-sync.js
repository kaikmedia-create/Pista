// Intervals.icu API bridge. The athlete's personal API key lives only in memory.
// No tracking state, backup, localStorage, sessionStorage or service-worker messages are used.
export const INTERVALS_API_BASE = 'https://intervals.icu/api/v1/athlete/0';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const numberKm = value => {
  const n = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 100) throw new Error('Ungültige Laufdistanz.');
  return Math.round(n * 1000);
};
const distanceToken = meters => meters % 1000 === 0 ? (meters / 1000) + 'km' : meters + 'mtr';
const hillTitle = /^Berganläufe\s*·\s*(\d+)\s*×\s*(\d+)\s*Sek\.$/u;
const hillDistanceTitle = /^Berganläufe\s*·\s*(\d+)\s*×\s*(\d+(?:[.,]\d{1,3})?)\s*km$/u;
const timeToken = seconds => seconds % 60 === 0 ? (seconds / 60) + 'm' : seconds + 's';

export function canSyncRunningWorkout(workout) {
  return Boolean(workout && ['easy', 'interval'].includes(workout.runKind) &&
    Number.isFinite(workout.runDistanceKm) && Array.isArray(workout.steps) && DATE.test(workout.date) &&
    (workout.runDistanceKm > 0 || (workout.runDistanceKm === 0 && workout.runKind === 'interval' &&
      workout.steps.some(step => step.id === 'run' && hillTitle.test(step.title)))));
}

// Keep timed runs within the existing steps schema: an open v3.7 tab must not
// strip required new fields when it saves a note. Titles and instructions are
// checked against one another before any upload, including the final recovery.
function structuredHillRun(workout) {
  const oneStep = id => {
    const matches = workout.steps.filter(step => step.id === id);
    return matches.length === 1 ? matches[0] : null;
  };
  const run = oneStep('run'), warm = oneStep('run-warmup'), cool = oneStep('run-cooldown');
  const title = run && hillTitle.exec(run.title);
  const detail = run && /^(\d+)\s*×\s*(\d+)\s*Sek\./u.exec(run.details);
  const recovery = run && /Nach jedem Anlauf (\d+) Sek\. gehen oder stehen \((\d+) Erholungspausen, auch nach dem letzten Anlauf\)\./u.exec(run.details);
  const effort = run && /Anstrengung\s+(\d+)–(\d+)\/10/u.exec(run.details);
  const warmTitle = warm && /^Einlaufen\s*·\s*(\d+)\s*Min\.$/u.exec(warm.title);
  const warmDetail = warm && /^(\d+)\s*Min\./u.exec(warm.details);
  const coolTitle = cool && /^Auslaufen\s*·\s*(\d+)\s*Min\.$/u.exec(cool.title);
  const coolDetail = cool && /^(\d+)\s*Min\./u.exec(cool.details);
  if (!title || !detail || !recovery || !effort || !warmTitle || !warmDetail || !coolTitle || !coolDetail) {
    throw new Error('Die Berganläufe können nicht zuverlässig gelesen werden. Keine Übertragung.');
  }
  const reps = Number(title[1]), fastSeconds = Number(title[2]);
  const recoverSeconds = Number(recovery[1]), recoveryCount = Number(recovery[2]);
  const warmSeconds = Number(warmTitle[1]) * 60, coolSeconds = Number(coolTitle[1]) * 60;
  const low = Number(effort[1]), high = Number(effort[2]);
  if (workout.runDistanceKm !== 0 || reps < 2 || reps > 8 || fastSeconds < 6 || fastSeconds > 12 ||
      reps !== Number(detail[1]) || fastSeconds !== Number(detail[2]) || recoveryCount !== reps ||
      recoverSeconds < 90 || recoverSeconds > 180 ||
      warmSeconds < 300 || warmSeconds > 1800 || coolSeconds < 300 || coolSeconds > 1800 ||
      Number(warmTitle[1]) !== Number(warmDetail[1]) || Number(coolTitle[1]) !== Number(coolDetail[1]) ||
      low < 5 || high > 8 || low > high) {
    throw new Error('Berganlauf-Wiederholungen, Zeiten oder Erholungspausen widersprechen dem Plan. Keine Übertragung.');
  }
  return {kind: 'hill', reps, fastSeconds, recoverSeconds, recoveryCount, warmSeconds, coolSeconds,
    totalSeconds: warmSeconds + reps * fastSeconds + recoveryCount * recoverSeconds + coolSeconds,
    effort: low + '–' + high + '/10'};
}

// Distance hills also use only schema-v1 fields. Convert to whole metres before
// comparing: no rounded-away distance or recovery may reach the athlete's watch.
function hillMeters(value) {
  const n = Number(String(value).replace(',', '.')), meters = n * 1000;
  if (!Number.isFinite(n) || n <= 0 || n > 100 || Math.round(meters) < 1 || Math.abs(meters - Math.round(meters)) > 1e-7) {
    throw new Error('Die Berganlauf-Distanz muss positiv und in ganzen Metern angegeben sein. Keine Übertragung.');
  }
  return Math.round(meters);
}

function structuredDistanceHillRun(workout) {
  const oneStep = id => {
    const matches = workout.steps.filter(step => step.id === id);
    return matches.length === 1 ? matches[0] : null;
  };
  const run = oneStep('run'), warm = oneStep('run-warmup'), cool = oneStep('run-cooldown');
  const title = run && hillDistanceTitle.exec(run.title);
  const detail = run && /^(\d+)\s*×\s*(\d+(?:[.,]\d{1,3})?)\s*km\s*\((\d+)\s*m\) kontrolliert bergauf beschleunigen, Anstrengung\s+(\d+)–(\d+)\/10, kein maximaler Sprint\./u.exec(run.details);
  const recoveries = [...String(run?.details || '').matchAll(/Nach jedem Anlauf (\d+(?:[.,]\d{1,3})?) km langsam gehen \((\d+) Erholungswege, auch nach dem letzten Anlauf\)\./gu)];
  const warmTitle = warm && /^Einlaufen\s*·\s*(\d+(?:[.,]\d{1,3})?)\s*km$/u.exec(warm.title);
  const warmDetail = warm && /^(\d+(?:[.,]\d{1,3})?)\s*km(?:\s|$)/u.exec(warm.details);
  const coolTitle = cool && /^Auslaufen\s*·\s*(\d+(?:[.,]\d{1,3})?)\s*km$/u.exec(cool.title);
  const coolDetail = cool && /^(\d+(?:[.,]\d{1,3})?)\s*km(?:\s|$)/u.exec(cool.details);
  if (!title || !detail || recoveries.length !== 1 || !warmTitle || !warmDetail || !coolTitle || !coolDetail ||
      (String(run?.details || '').match(/Nach jedem Anlauf/g) || []).length !== 1) {
    throw new Error('Die Berganlauf-Strecken können nicht zuverlässig gelesen werden. Keine Übertragung.');
  }
  const total = hillMeters(workout.runDistanceKm), reps = Number(title[1]);
  const fast = hillMeters(title[2]), recover = hillMeters(recoveries[0][1]), recoveryCount = Number(recoveries[0][2]);
  const warmMeters = hillMeters(warmTitle[1]), coolMeters = hillMeters(coolTitle[1]);
  const low = Number(detail[4]), high = Number(detail[5]);
  if (reps < 2 || reps > 8 || fast < 20 || fast > 100 || recover < 100 || recover > 500 ||
      warmMeters < 500 || warmMeters > 5000 || coolMeters < 500 || coolMeters > 5000 ||
      reps !== Number(detail[1]) || fast !== hillMeters(detail[2]) || fast !== Number(detail[3]) ||
      recoveryCount !== reps || warmMeters !== hillMeters(warmDetail[1]) || coolMeters !== hillMeters(coolDetail[1]) ||
      low < 5 || high > 8 || low > high ||
      total !== warmMeters + reps * fast + recoveryCount * recover + coolMeters) {
    throw new Error('Berganlauf-Wiederholungen, Erholungswege oder Gesamtdistanz widersprechen dem Plan. Keine Übertragung.');
  }
  return {kind: 'hill-distance', total, reps, fast, recover, recoveryCount, warmMeters, coolMeters,
    effort: low + '–' + high + '/10'};
}

export function structuredRun(workout) {
  if (!canSyncRunningWorkout(workout)) {
    throw new Error('Für dieses Training fehlen eindeutige Laufabschnitte. Es wird nichts übertragen.');
  }
  if (workout.runKind === 'interval' && workout.steps.some(step => step.id === 'run' && hillTitle.test(step.title))) {
    return structuredHillRun(workout);
  }
  if (workout.runKind === 'interval' && workout.steps.some(step => step.id === 'run' && hillDistanceTitle.test(step.title))) {
    return structuredDistanceHillRun(workout);
  }
  const total = Math.round(workout.runDistanceKm * 1000);
  if (workout.runKind === 'easy') {
    const run = workout.steps.find(step => step.id === 'run');
    const match = run && /^Dauerlauf\s*·\s*(\d+(?:,\d+)?)\s*km/u.exec(run.title);
    if (!match || numberKm(match[1]) !== total) {
      throw new Error('Dauerlauf und Distanz stimmen nicht überein. Bitte den Plan in Pista prüfen.');
    }
    return {kind: 'easy', total, effort: '3–4/10'};
  }
  const run = workout.steps.find(step => step.id === 'run');
  const title = run && /^Intervalle\s*·\s*(\d+)\s*×\s*(\d+)\s*m\s*·\s*(\d+(?:,\d+)?)\s*km gesamt$/u.exec(run.title);
  const warmStep = workout.steps.find(step => step.id === 'run-warmup');
  const warm = warmStep
    ? /^Einlaufen\s*·\s*(\d+(?:,\d+)?)\s*km/u.exec(warmStep.title)
    : run && /(\d+(?:,\d+)?)\s*km locker einlaufen/u.exec(run.details);
  const recovery = run && /dazwischen jeweils\s+(\d+)\s*m/u.exec(run.details);
  const cool = run && /zuletzt\s+(\d+(?:,\d+)?)\s*km locker auslaufen/u.exec(run.details);
  const effort = run && /Anstrengung\s+(\d+)\/10/u.exec(run.details);
  if (!title || !warm || !recovery || !cool || !effort) {
    throw new Error('Die Intervalle können nicht zuverlässig gelesen werden. Keine Übertragung.');
  }
  const reps = Number(title[1]), fast = Number(title[2]), recover = Number(recovery[1]);
  const warmMeters = numberKm(warm[1]), coolMeters = numberKm(cool[1]);
  const rpe = Number(effort[1]);
  if (reps < 1 || reps > 30 || fast < 50 || fast > 10000 || recover < 50 || recover > 10000 ||
      rpe < 1 || rpe > 10 || total !== numberKm(title[3]) ||
      warmMeters + reps * fast + (reps - 1) * recover + coolMeters !== total) {
    throw new Error('Intervall-Wiederholungen, Pausen oder Gesamtdistanz widersprechen dem Plan. Keine Übertragung.');
  }
  return {kind: 'interval', total, reps, fast, recover, warmMeters, coolMeters, effort: rpe};
}

export function buildIntervalsEvent(workout, planId) {
  if (typeof planId !== 'string' || !planId || !/^[\w.-]{1,120}$/.test(planId) ||
      typeof workout?.id !== 'string' || !/^[\w.-]{1,120}$/.test(workout.id)) {
    throw new Error('Die Trainings-ID kann nicht sicher übertragen werden.');
  }
  const run = structuredRun(workout);
  let lines;
  if (run.kind === 'easy') {
    lines = ['Dauerlauf', '- Locker im Sprechtempo, Zone 2 (Anstrengung 3 bis 4 von 10) ' +
      distanceToken(run.total) + ' intensity=active'];
  } else if (run.kind === 'hill') {
    // Intervals.icu uses m for minutes and s for seconds, never "min"/"sec".
    // Each run includes its full recovery, even the final run before cooldown.
    lines = ['Aufwaermen', '- Locker einlaufen ' + timeToken(run.warmSeconds) + ' intensity=warmup',
      '', 'Berganlaeufe kontrolliert; bei Glaette, Schmerzen oder Muedigkeit den schnellen Teil auslassen'];
    for (let i = 0; i < run.reps; i++) {
      lines.push('- Kontrolliert bergauf, Anstrengung ' + run.effort.replace('–', ' bis ').replace('/10', ' von 10') +
        ', kein Vollgas ' + timeToken(run.fastSeconds) + ' intensity=active');
      lines.push('- Gehen oder stehen, vollstaendig erholen ' + timeToken(run.recoverSeconds) + ' intensity=recovery');
    }
    lines.push('', 'Auslaufen', '- Locker auslaufen ' + timeToken(run.coolSeconds) + ' intensity=cooldown');
  } else if (run.kind === 'hill-distance') {
    lines = ['Aufwaermen', '- Locker einlaufen ' + distanceToken(run.warmMeters) + ' intensity=warmup',
      '', 'Berganlaeufe kontrolliert; bei Glaette, Schmerzen oder Muedigkeit den schnellen Teil auslassen'];
    for (let i = 0; i < run.reps; i++) {
      lines.push('- Kontrolliert bergauf, Anstrengung ' + run.effort.replace('–', ' bis ').replace('/10', ' von 10') +
        ', kein Vollgas ' + distanceToken(run.fast) + ' intensity=active');
      lines.push('- Langsam zurueckgehen, vollstaendig erholen; bei Bedarf Uhr pausieren ' +
        distanceToken(run.recover) + ' intensity=recovery');
    }
    lines.push('', 'Auslaufen', '- Locker auslaufen ' + distanceToken(run.coolMeters) + ' intensity=cooldown');
  } else {
    lines = [
      'Aufwaermen',
      '- Locker einlaufen ' + distanceToken(run.warmMeters) + ' intensity=warmup',
      '',
      'Intervalle kontrolliert, kein Sprint'
    ];
    for (let i = 0; i < run.reps; i++) {
      lines.push('- Zuegig, Anstrengung ' + run.effort + ' von 10 ' +
        distanceToken(run.fast) + ' intensity=active');
      if (i < run.reps - 1) {
        lines.push('- Sehr locker traben ' + distanceToken(run.recover) + ' intensity=recovery');
      }
    }
    lines.push('', 'Auslaufen',
      '- Locker auslaufen ' + distanceToken(run.coolMeters) + ' intensity=cooldown');
  }
  const externalId = 'pista:v1:' + planId + ':' + workout.id;
  if (externalId.length > 255) throw new Error('Die Trainings-ID ist zu lang.');
  return {
    category: 'WORKOUT',
    type: 'Run',
    external_id: externalId,
    start_date_local: workout.date + 'T00:00:00',
    name: ('Pista · ' + workout.title).slice(0, 120),
    description: lines.join('\n')
  };
}

export function createIntervalsClient({fetchImpl = globalThis.fetch, base = INTERVALS_API_BASE} = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch fehlt.');
  if (base !== INTERVALS_API_BASE) throw new Error('Nur die offizielle Intervals.icu-API ist erlaubt.');
  let secret = null;

  async function request(route, method, body, credential) {
    const headers = {Authorization: 'Basic ' + btoa('API_KEY:' + credential)};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await fetchImpl(base + route, {
        method, headers, ...(body === undefined ? {} : {body: JSON.stringify(body)}),
        mode: 'cors', cache: 'no-store', credentials: 'omit',
        redirect: 'error', referrerPolicy: 'no-referrer'
      });
    } catch {
      throw new Error('Intervals.icu ist nicht erreichbar. Internetverbindung und Browserzugriff prüfen.');
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error('Intervals.icu hat den API-Schlüssel abgelehnt.');
      if (response.status === 429) throw new Error('Intervals.icu begrenzt gerade Anfragen. Bitte später erneut versuchen.');
      throw new Error('Intervals.icu hat mit HTTP ' + response.status + ' geantwortet.');
    }
    try { return await response.json(); }
    catch { throw new Error('Intervals.icu hat keine lesbare Antwort zurückgegeben.'); }
  }

  return {
    get connected() { return Boolean(secret); },
    async connect(value, day) {
      if (typeof value !== 'string' || !/^[\x21-\x7e]{8,256}$/.test(value)) {
        throw new Error('Bitte einen gültigen API-Schlüssel ohne Leerzeichen eingeben.');
      }
      if (!DATE.test(day)) throw new Error('Ungültiges Datum.');
      // Verify calendar access before retaining the key in the session.
      const list = await request('/events?oldest=' + day + '&newest=' + day, 'GET', undefined, value);
      if (!Array.isArray(list)) throw new Error('Intervals.icu hat die Kalenderverbindung nicht bestätigt.');
      secret = value;
      return true;
    },
    async sync(planId, workouts) {
      if (!secret) throw new Error('Bitte zuerst mit Intervals.icu verbinden.');
      if (!Array.isArray(workouts) || !workouts.length || workouts.length > 50) {
        throw new Error('Bitte ein bis 50 Lauftrainings auswählen.');
      }
      // Fail closed: validate every workout before making any network write.
      const events = workouts.map(workout => buildIntervalsEvent(workout, planId));
      const ids = new Set(events.map(event => event.external_id));
      if (ids.size !== events.length) throw new Error('Doppelte Trainings-ID. Keine Übertragung.');
      const saved = await request('/events/bulk?upsert=true', 'POST', events, secret);
      if (!Array.isArray(saved) || saved.length !== events.length ||
          events.some(event => !saved.some(row => row.external_id === event.external_id &&
            row.category === 'WORKOUT' && row.type === 'Run' &&
            Array.isArray(row.workout_doc?.steps) && row.workout_doc.steps.length))) {
        throw new Error('Intervals.icu konnte die Trainingsstruktur nicht bestätigen. Bitte dort den Kalender prüfen, bevor du erneut synchronisierst.');
      }
      return {count: saved.length, events: saved};
    },
    disconnect() { secret = null; }
  };
}
