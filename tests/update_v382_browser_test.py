"""Real, one-click 3.8.1 -> 3.8.2 upgrades with preserved revision-5 data.

The old application is restored from its published Git commit, not rebuilt.
All browser profiles and athlete data are synthetic and isolated. Run after
the final release build: python tests/update_v382_browser_test.py
"""
from __future__ import annotations

import argparse
import hashlib
import http.server
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import traceback

from playwright.sync_api import expect, sync_playwright

from browser_test import verify_pdf
from pwa_browser_test import ReleaseHandler, WORKER_VERSION, wait_for_page_condition, wait_for_saved_note, wait_for_settled_update
from pwa_single_click_browser_test import AUDIT, assert_one_click_audit


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'test-results'
OLD_COMMIT = '64b24bc39ae0fbd68df3f1eb8da163e499da2c64'
OLD_RELEASE = '6be3c6b84af069afa2e32b8c8f01c8be6b1511ebb9ae76c3d1512bfa9ad3e35b'
STATE_KEY = 'pista.state.v1'
R5_BACKUP = 'pista.plan-review.previous.r5'
R6_BACKUP = 'pista.plan-review.previous.r6'
APP_SNAPSHOT = 'pista.before-app-update.v1'
NOTE_ID = 'tpab-2026-12-19-b'
HILLS = {'tpab-2026-12-19-b': 3460, 'tpab-2027-01-02-b': 3700, 'tpab-2027-01-16-b': 3940}
CLOCK = """(() => {
    const OriginalDate=Date, now=OriginalDate.parse('2026-12-11T12:00:00+01:00');
    globalThis.Date=class extends OriginalDate {
        constructor(...args){super(...(args.length?args:[now]));}
        static now(){return now;}
    };
})();"""
results = []


def passed(name):
    results.append(name)
    print('PASS:', name, flush=True)


def raw(page, key=STATE_KEY):
    return page.evaluate('(key) => localStorage.getItem(key)', key)


def saved(page):
    return json.loads(raw(page))


def close_dialog(page):
    page.locator('#modal [data-action="close"]').click()


def week(page, day):
    page.locator(f'[data-action="tracker-week"][data-date="{day}"]').click()


def open_workout(page, wid):
    page.locator(f'[data-action="open"][data-id="{wid}"]').click()


def verify_release(directory, version, expected_id=None):
    release = json.loads((directory / 'version.json').read_text())
    assert release['version'] == version
    if expected_id:
        assert release['id'] == expected_id
    for relative, digest in release['assets'].items():
        assert hashlib.sha256((directory / relative).read_bytes()).hexdigest() == digest, relative
    return release


def prepare_releases(parent):
    def published(path):
        return subprocess.run(['git', 'show', OLD_COMMIT + ':' + path], cwd=ROOT,
                              capture_output=True, check=True).stdout
    old_meta = json.loads(published('version.json'))
    previous = parent / 'published-v381' / 'Pista'
    for relative in set(old_meta['assets']) | {'version.js', 'version.json', 'sw.js'}:
        target = previous / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(published(relative))
    verify_release(previous, '3.8.1', OLD_RELEASE)

    release = verify_release(ROOT, '3.8.2')
    assert release['id'] != OLD_RELEASE
    current = parent / 'current' / 'Pista'
    for relative in set(release['assets']) | {'version.js', 'version.json', 'sw.js'}:
        target = current / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / relative, target)
    verify_release(current, '3.8.2', release['id'])
    return previous, current, release


def launch_old(page, url):
    page.goto(url)
    expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
    wait_for_page_condition(page, '() => Boolean(navigator.serviceWorker.controller)')
    assert page.evaluate(WORKER_VERSION)['id'] == OLD_RELEASE
    assert saved(page)['plan']['revision'] == 5
    page.locator('#data-button').click()
    expect(page.locator('#app-update-status')).to_have_attribute('data-status', 'current', timeout=45000)
    close_dialog(page)


def seed_progress(page):
    for start, wid, note in [
        ('2026-12-07', 'tpab-2026-12-09-a', 'PRIVATE_V382: Erledigter Lauf. Ä, ß, 東京.\nZweite Zeile 🏃.'),
        ('2026-12-07', 'tpab-2026-12-10-s', 'PRIVATE_V382: Kraft erledigt.'),
        ('2026-12-07', 'tpab-2026-12-11-rest', 'PRIVATE_V382: Erholung abgehakt.'),
        ('2027-01-11', 'tpab-2027-01-16-b', 'PRIVATE_V382: Zukünftiger Bergtermin bereits erledigt; Zeitfassung erhalten.'),
    ]:
        week(page, start)
        open_workout(page, wid)
        page.locator('#workout-note').fill(note)
        page.locator('#detail-done').click()
        close_dialog(page)
    old_backup = json.dumps({'version': 1, 'plan': json.loads((ROOT / 'tests/fixtures/plan-v37.json').read_text()),
                             'progress': {}, 'updatedAt': '2026-12-10T10:00:00.000Z'}, ensure_ascii=False, indent=2)
    page.evaluate(r"""async oldBackup => {
        const state=JSON.parse(localStorage.getItem('pista.state.v1'));
        state.plan.description='Meine persönliche Planbeschreibung bleibt.';
        state.plan.targetDate='2027-07-17';state.plan.targetLabel='Mein bestätigter Termin';
        state.plan.goalSummary='Mein persönliches Ziel.';
        state.plan.workouts.find(w=>w.id==='tpab-2026-12-23-a').date='2026-12-22';
        state.plan.workouts.find(w=>w.id==='tpab-2026-12-27-b').description='Persönlich angepasste Intervalle.';
        state.plan.workouts=state.plan.workouts.filter(w=>w.id!=='tpab-2027-01-06-a');
        const extra=structuredClone(state.plan.workouts.find(w=>w.id==='tpab-2026-12-20-rest'));
        extra.id='my-v382-extra';extra.title='Mein eigener Zusatztermin';extra.type='mobility';
        extra.steps=[{id:'my-step',title:'Eigene Übung',details:'Persönlich vereinbart.'}];
        state.plan.workouts.push(extra);
        state.progress[extra.id]={done:false,steps:{'my-step':true},note:'PRIVATE_V382: Eigener Fortschritt.',completedAt:null};
        const hill=state.plan.workouts.find(w=>w.id==='tpab-2026-12-19-b');
        state.progress[hill.id]={done:false,steps:Object.fromEntries(hill.steps.map(s=>[s.id,['run','row'].includes(s.id)])),
            note:'PRIVATE_V382: Offener Bergtermin mit Teilfortschritt.\nAlles behalten.',completedAt:null};
        localStorage.setItem('pista.state.v1',JSON.stringify(state,null,2));
        localStorage.setItem('pista.plan-review.previous.r5',oldBackup);
        localStorage.setItem('pista.previous.v1','Vorherige Importsicherung bleibt');
        localStorage.setItem('unrelated-v382-data','Unabhängige Daten bleiben');
        const cache=await caches.open('test-v382-unrelated-cache');
        await cache.put(new URL('/v382-unrelated-marker',location.href),new Response('kept'));
    }""", old_backup)
    page.reload()
    expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
    wait_for_settled_update(page)
    return old_backup


def assert_preserved(before, after, edited_note=None):
    assert after['version'] == 1 and after['plan']['schemaVersion'] == 1
    assert after['plan']['revision'] == 6
    for key in ('id', 'title', 'description', 'targetDate', 'targetLabel', 'goalSummary'):
        assert after['plan'][key] == before['plan'][key], ('plan metadata', key)
    old = {w['id']: w for w in before['plan']['workouts']}
    new = {w['id']: w for w in after['plan']['workouts']}
    assert set(new) == set(old), 'Stable IDs, additions and deliberate deletions must survive'
    for wid, workout in old.items():
        eligible = wid in HILLS and not before['progress'].get(wid, {}).get('done')
        if eligible:
            assert round(new[wid]['runDistanceKm'] * 1000) == HILLS[wid]
            assert [s['id'] for s in new[wid]['steps']] == [s['id'] for s in workout['steps']]
            for key in ('date', 'startTime', 'endTime', 'durationMinutes', 'type', 'runKind'):
                assert new[wid][key] == workout[key], (wid, key)
        else:
            assert new[wid] == workout, ('protected/non-hill workout changed', wid)
    for wid, progress in before['progress'].items():
        actual = after['progress'][wid]
        for key in ('done', 'note', 'completedAt'):
            expected = edited_note if wid == NOTE_ID and key == 'note' and edited_note is not None else progress[key]
            assert actual[key] == expected, (wid, key, expected, actual[key])
        for sid, value in progress.get('steps', {}).items():
            assert actual['steps'].get(sid) is value, ('legacy flag', wid, sid)


def assert_layout(page):
    assert page.evaluate('() => document.documentElement.scrollWidth <= innerWidth+1')
    assert page.locator('#modal').evaluate('(el) => el.scrollWidth <= el.clientWidth+1')
    assert page.locator('#modal .modal-body').evaluate('(el) => el.scrollWidth <= el.clientWidth+1')


def check_ui_pdf(page, engine):
    for width in (390, 1440):
        page.set_viewport_size({'width': width, 'height': 900 if width == 1440 else 844})
        for start, wid, total, week_total in [
            ('2026-12-14', 'tpab-2026-12-19-b', '3,46', '7,86'),
            ('2026-12-28', 'tpab-2027-01-02-b', '3,7', '8,1'),
        ]:
            week(page, start)
            volume = page.locator('.by-week-volume').inner_text()
            assert week_total in volume, ('Exact weekly distance, including walking', volume)
            assert 'Lauf nach Zeit' not in volume
            goal = page.locator('.by-week-goal:not(.by-week-volume)').inner_text()
            assert not re.search(r'8[-\s]*(?:Sek\.|Sekunden|s\b)', goal)
            open_workout(page, wid)
            text = page.locator('#modal').inner_text()
            assert total in text
            assert re.search(r'(?:0,04\s*km|40\s*m)', text)
            assert re.search(r'(?:0,2(?:0)?\s*km|200\s*m)', text)
            assert re.search(r'auch nach dem letzten Anlauf', text)
            assert not re.search(r'8[-\s]*(?:Sek\.|Sekunden|s\b)', text)
            assert page.locator('#detail-done').count() == 1
            assert_layout(page)
            page.screenshot(path=str(OUT / f'{engine}-v382-{wid}-{width}.png'), full_page=True)
            close_dialog(page)
        week(page, '2027-01-11')
        open_workout(page, 'tpab-2027-01-16-b')
        assert '8 Sek.' in page.locator('#modal').inner_text(), 'Completed hill history must retain its old prescription'
        expect(page.locator('#detail-done')).to_have_attribute('aria-pressed', 'true')
        close_dialog(page)

    page.locator('nav:visible [data-view="progress"]').click()
    page.locator('main [data-action="export"]').click()
    page.locator('input[name="pdf-layout"][value="checklist"]').check()
    page.locator('input[name="pdf-mode"][value="week"]').check()
    page.locator('#pdf-date').fill('2026-12-14')
    page.locator('#pdf-details').check()
    with page.expect_download() as download:
        page.locator('[data-action="export-pdf"]').click()
    path = OUT / f'{engine}-v382-distance-hills.pdf'
    download.value.save_as(path)
    text = verify_pdf(path, required=('3,46',))
    assert re.search(r'(?:0,04\s*km|40\s*m)', text)
    assert re.search(r'(?:0,2(?:0)?\s*km|200\s*m)', text)
    assert not re.search(r'8[-\s]*(?:Sek\.|Sekunden|s\b)', text), 'PDF weekly goals must follow the actual migrated hill session'
    assert 'PRIVATE_V382' not in text
    close_dialog(page)

    # December ends before the January 2 hill session. Its partial final week
    # must still use that week's actual migrated quality-session goal, rather
    # than the intentionally preserved metadata of December 28–31.
    page.locator('main [data-action="export"]').click()
    page.locator('input[name="pdf-layout"][value="checklist"]').check()
    page.locator('input[name="pdf-mode"][value="month"]').check()
    page.locator('#pdf-date').fill('2026-12-01')
    page.locator('#pdf-details').uncheck()
    with page.expect_download() as download:
        page.locator('[data-action="export-pdf"]').click()
    month_path = OUT / f'{engine}-v382-december-month.pdf'
    download.value.save_as(month_path)
    month_text = verify_pdf(month_path)
    assert re.search(r'5\s*[×x]\s*0,04\s*km', month_text), 'The December export must use the January 2 hill goal for the shared week'
    assert not re.search(r'8[-\s]*(?:Sek\.|Sekunden|s\b)', month_text), 'A partial exported week must not restore stale timed hill goals'
    assert 'PRIVATE_V382' not in month_text
    close_dialog(page)
    page.locator('nav:visible [data-view="plan"]').click()


def run_upgrade(browser, engine, server, url, previous, current, release):
    server.release_directory = previous.parent
    context = browser.new_context(viewport={'width': 390, 'height': 844}, locale='de-DE',
                                  timezone_id='Europe/Berlin', reduced_motion='reduce', accept_downloads=True)
    context.add_init_script(CLOCK)
    context.add_init_script(AUDIT)
    page = context.new_page()
    errors, navigations = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        launch_old(page, url)
        prior_r5_backup = seed_progress(page)
        second = context.new_page()
        second.on('pageerror', lambda error: errors.append(str(error)))
        launch_old(second, url)
        week(second, '2026-12-14')
        open_workout(second, NOTE_ID)
        original_note = 'PRIVATE_V382: Alter Tab bleibt während der Umstellung geöffnet.\n💪'
        second.locator('#workout-note').fill(original_note)
        wait_for_saved_note(page, NOTE_ID, original_note)
        second.evaluate("window.oldV381Document='still open'")
        page.evaluate("() => localStorage.setItem('pista.state.v1',JSON.stringify(JSON.parse(localStorage.getItem('pista.state.v1')),null,2))")
        before_raw = raw(page)
        before = json.loads(before_raw)
        page.on('framenavigated', lambda frame: navigations.append(frame.url) if frame == page.main_frame else None)

        page.locator('#data-button').click()
        expect(page.locator('#app-update-status')).to_have_attribute('data-status', 'current')
        button = page.locator('#app-apply-button')
        expect(button).to_be_enabled()
        server.release_directory = current.parent
        with page.expect_navigation(wait_until='domcontentloaded', timeout=45000):
            button.click()
        expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
        wait_for_page_condition(page, '() => globalThis.PISTA_RELEASE?.id === ' + json.dumps(release['id']))
        assert page.evaluate(WORKER_VERSION)['id'] == release['id']
        assert len(navigations) == 1, navigations
        assert_one_click_audit(page)
        after = saved(page)
        assert_preserved(before, after)
        assert raw(page, R6_BACKUP) == before_raw
        assert raw(page, APP_SNAPSHOT) == before_raw
        assert raw(page, R5_BACKUP) == prior_r5_backup
        assert raw(page, 'pista.previous.v1') == 'Vorherige Importsicherung bleibt'
        assert raw(page, 'unrelated-v382-data') == 'Unabhängige Daten bleiben'
        assert page.evaluate("async () => (await caches.keys()).includes('test-v382-unrelated-cache')")
        passed(engine + ': one click upgrades the real 3.8.1 worker and preserves progress plus exact r5/r6 backups')

        assert second.evaluate('window.oldV381Document') == 'still open'
        expect(second.locator('#workout-note')).to_have_value(original_note)
        edited_note = 'PRIVATE_V382: Nach der Umstellung im alten Tab ergänzt.\nÄ, ß und 🏃'
        second.locator('#workout-note').fill(edited_note)
        wait_for_saved_note(page, NOTE_ID, edited_note)
        wait_for_saved_note(second, NOTE_ID, edited_note)
        after_edit = saved(page)
        assert_preserved(before, after_edit, edited_note)
        assert after_edit['plan'] == after['plan'], 'Old app normalization must not strip distance fields or restore revision 5'
        assert raw(page, R6_BACKUP) == before_raw
        assert raw(page, R5_BACKUP) == prior_r5_backup
        assert second.evaluate('window.oldV381Document') == 'still open'
        passed(engine + ': an unchanged old tab saves its note without losing the revised distances or forcing a reload')

        check_ui_pdf(page, engine)
        passed(engine + ': exact kilometre totals agree on mobile, desktop, weekly and partial-week monthly A4 PDFs')
        wait_for_settled_update(page)
        preserved_raw = raw(page)
        context.set_offline(True)
        wait_for_page_condition(page, '() => navigator.onLine === false')
        page.reload()
        expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
        assert raw(page) == preserved_raw
        assert_preserved(before, saved(page), edited_note)
        week(page, '2026-12-14')
        open_workout(page, NOTE_ID)
        expect(page.locator('#workout-note')).to_have_value(edited_note)
        assert '3,46' in page.locator('#modal').inner_text()
        page.screenshot(path=str(OUT / f'{engine}-v382-offline.png'), full_page=True)
        assert raw(page, R6_BACKUP) == before_raw
        assert raw(page, R5_BACKUP) == prior_r5_backup
        assert_one_click_audit(page)
        assert not errors, errors
        passed(engine + ': the distance plan, protected completed hills and all progress survive an offline reload')
    except Exception:
        diagnostic = {'engine': engine, 'release': release['id'], 'navigations': navigations,
                      'pageErrors': errors, 'traceback': traceback.format_exc()}
        try:
            diagnostic['page'] = page.evaluate("""async () => {
                const worker=w=>w?{state:w.state,scriptURL:w.scriptURL}:null;
                const registration=await Promise.race([
                    navigator.serviceWorker.getRegistration().then(r=>r?{active:worker(r.active),waiting:worker(r.waiting),installing:worker(r.installing)}:null),
                    new Promise(resolve=>setTimeout(()=>resolve('query timeout'),1000))
                ]);
                return {status:document.querySelector('#app-update-status')?.dataset.status,
                    text:document.querySelector('#app-update-status')?.textContent,
                    release:globalThis.PISTA_RELEASE,controller:worker(navigator.serviceWorker.controller),registration,
                    audit:JSON.parse(sessionStorage.getItem('test.single-click.audit')||'{}')};
            }""")
        except Exception as diagnostic_error:
            diagnostic['diagnosticError'] = str(diagnostic_error)
        (OUT / f'FAIL-{engine}-v382-diagnostic.json').write_text(json.dumps(diagnostic, ensure_ascii=False, indent=2))
        print('V382 FAILURE DIAGNOSTIC:', json.dumps(diagnostic, ensure_ascii=False), flush=True)
        for index, target in enumerate(context.pages):
            try:
                target.screenshot(path=str(OUT / f'FAIL-{engine}-v382-tab-{index}.png'), full_page=True)
            except Exception:
                pass
        raise
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--engine', action='append', choices=('chromium', 'webkit'))
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='pista-v382-real-upgrade-') as directory:
        previous, current, release = prepare_releases(Path(directory))
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), ReleaseHandler)
        server.release_directory = previous.parent
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/Pista/index.html#plan'
        try:
            with sync_playwright() as playwright:
                for engine in args.engine or ('chromium', 'webkit'):
                    with getattr(playwright, engine).launch(headless=True) as browser:
                        run_upgrade(browser, engine, server, url, previous, current, release)
        finally:
            server.shutdown()
            server.server_close()
            (OUT / 'update-v382-results.json').write_text(json.dumps({
                'passed': len(results), 'checks': results, 'oldCommit': OLD_COMMIT,
                'oldRelease': OLD_RELEASE, 'newRelease': release['id'], 'version': release['version'],
                'testDate': '2026-12-11', 'timezone': 'Europe/Berlin',
            }, ensure_ascii=False, indent=2))
    print(f'ALL {len(results)} V3.8.2 UPGRADE CHECKS PASSED', flush=True)


if __name__ == '__main__':
    main()
