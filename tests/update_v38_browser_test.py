"""Real v3.7 -> v3.8 upgrades with isolated, synthetic athlete data.

The old release is an immutable archive from the public 80d8ab0 commit.  It is
never rebuilt from current source.  A local server changes releases underneath
real Chromium/WebKit service workers; no existing user's browser is accessed.
Run after ``npm run release:build``: python tests/update_v38_browser_test.py
"""
from __future__ import annotations

import hashlib
import http.server
import json
from pathlib import Path
import re
import shutil
import tarfile
import tempfile
import threading
import traceback

from playwright.sync_api import expect, sync_playwright

from browser_test import verify_pdf
from pwa_browser_test import (
    ReleaseHandler,
    WORKER_VERSION,
    wait_for_page_condition,
    wait_for_saved_note,
    wait_for_settled_update,
)


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'test-results'
OUT.mkdir(exist_ok=True)
ARCHIVE_SHA256 = '90e1e2ba034159f215163c62551a216cd9b8c428c87435a46c8e1dd90ee787ea'
OLD_RELEASE_ID = '54d799758dd872eff9d44e84af4a19322cec7d7f53921de5e4bb21a535bdeff3'
STATE_KEY = 'pista.state.v1'
REVISION_BACKUP = 'pista.plan-review.previous.r6'
SNAPSHOT_KEY = 'pista.before-app-update.v1'
CLOCK = """(() => {
    const OriginalDate=Date, now=OriginalDate.parse('2026-12-10T12:00:00+01:00');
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


def week(page, day='2026-12-07'):
    page.locator(f'[data-action="tracker-week"][data-date="{day}"]').click()


def open_workout(page, wid):
    page.locator(f'[data-action="open"][data-id="{wid}"]').click()


def prepare_releases(parent):
    archive = ROOT / 'tests/fixtures/pista-v37-release.tar.gz'
    assert hashlib.sha256(archive.read_bytes()).hexdigest() == ARCHIVE_SHA256
    previous = parent / 'published-v37' / 'Pista'
    with tarfile.open(archive, 'r:gz') as source:
        for member in source.getmembers():
            relative = Path(member.name)
            assert not relative.is_absolute() and '..' not in relative.parts
            if member.isdir():
                continue
            assert member.isfile(), 'The fixture must contain regular release files only'
            target = previous / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(source.extractfile(member).read())
    old = json.loads((previous / 'version.json').read_text())
    assert old['version'] == '3.7.0' and old['id'] == OLD_RELEASE_ID
    for relative, digest in old['assets'].items():
        assert hashlib.sha256((previous / relative).read_bytes()).hexdigest() == digest

    release = json.loads((ROOT / 'version.json').read_text())
    assert release['version'] == '3.8.2', 'Build the v3.8.2 release before running this suite'
    assert release['id'] != OLD_RELEASE_ID
    current = parent / 'current' / 'Pista'
    for relative in set(release['assets']) | {'version.js', 'version.json', 'sw.js'}:
        target = current / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / relative, target)
    for relative, digest in release['assets'].items():
        assert hashlib.sha256((current / relative).read_bytes()).hexdigest() == digest, (
            relative, 'stale release metadata; run npm run release:build')
    return previous, current, release


def context_for(browser):
    context = browser.new_context(
        viewport={'width': 390, 'height': 844}, locale='de-DE',
        timezone_id='Europe/Berlin', reduced_motion='reduce', accept_downloads=True)
    context.add_init_script(CLOCK)
    return context


def launch_old(page, url):
    page.goto(url)
    expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
    wait_for_page_condition(page, '() => navigator.serviceWorker.controller !== null')
    assert page.evaluate(WORKER_VERSION)['id'] == OLD_RELEASE_ID
    assert saved(page)['plan']['revision'] == 4
    wait_for_settled_update(page)


def seed_progress(page):
    # Use the actual released controls for training and rest-day completion.
    week(page)
    for wid, note in (
        ('tpab-2026-12-09-a', 'PRIVATE_V38: Erledigter Lauf. Ä, Ö, Ü, ß.\nZweite Zeile 🏃.'),
        ('tpab-2026-12-10-s', 'PRIVATE_V38: Kraft heute bereits erledigt.'),
    ):
        open_workout(page, wid)
        page.locator('#workout-note').fill(note)
        page.locator('#detail-done').click()
        close_dialog(page)
    week(page, '2026-11-30')
    page.locator('[data-action="done"][data-id="tpab-2026-12-06-rest"]').click()
    week(page, '2026-12-14')
    open_workout(page, 'tpab-2026-12-17-s')
    page.locator('#workout-note').fill('PRIVATE_V38: Künftig datiert, aber schon abgehakt.')
    page.locator('#detail-done').click()
    close_dialog(page)

    # Only synthetic storage is edited to represent features from older imports:
    # custom metadata, legacy inert flags, a moved/deleted/extra workout.
    page.evaluate(r"""() => {
        const state=JSON.parse(localStorage.getItem('pista.state.v1'));
        state.plan.description='Meine persönlich ergänzte Planbeschreibung bleibt.';
        state.plan.targetDate='2027-07-15';
        state.plan.targetLabel='Mein bestätigter Termin';
        state.plan.goalSummary='Mein persönliches Ziel – bitte erhalten.';
        state.plan.workouts.find(w=>w.id==='tpab-2026-12-23-a').date='2026-12-22';
        state.plan.workouts.find(w=>w.id==='tpab-2026-12-27-b').description='Persönlich angepasste Einheit.';
        state.plan.workouts=state.plan.workouts.filter(w=>w.id!=='tpab-2027-01-06-a');
        const extra=structuredClone(state.plan.workouts.find(w=>w.id==='tpab-2026-12-20-rest'));
        extra.id='my-personal-v38-session';extra.type='mobility';extra.title='Mein Zusatztermin';
        extra.steps=[{id:'my-step',title:'Meine eigene Übung',details:'Persönlich festgelegte Anleitung.'}];
        state.plan.workouts.push(extra);
        state.progress[extra.id]={done:false,steps:{'my-step':true},note:'PRIVATE_V38: Eigene Notiz.',completedAt:null};
        const upcoming=state.plan.workouts.find(w=>w.id==='tpab-2026-12-12-b');
        state.progress[upcoming.id]={done:false,steps:Object.fromEntries(upcoming.steps.map(s=>[s.id,s.id==='row'])),
            note:'PRIVATE_V38: Offene Einheit, bisheriges Zugkraft-Flag bleibt.\nMit zweiter Zeile.',completedAt:null};
        localStorage.setItem('pista.state.v1',JSON.stringify(state,null,2));
        localStorage.setItem('pista.previous.v1','Vorherige Importsicherung');
        localStorage.setItem('pista.plan-review.previous.r4','Vorherige r4-Sicherung');
        localStorage.setItem('unrelated-v38-data','Daten einer anderen Funktion');
    }""")
    page.reload()
    expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
    wait_for_settled_update(page)
    return raw(page)


def assert_preserved(before, after, edited_note=None):
    for key in ('id', 'title', 'description', 'targetDate', 'targetLabel', 'goalSummary'):
        assert after['plan'][key] == before['plan'][key], ('plan metadata', key)
    for wid, progress in before['progress'].items():
        actual = after['progress'][wid]
        for key in ('done', 'note', 'completedAt'):
            expected = progress[key]
            if edited_note is not None and wid == 'tpab-2026-12-11-rest' and key == 'note':
                expected = edited_note
            assert actual[key] == expected, (wid, key, expected, actual[key])
        for sid, checked in progress['steps'].items():
            if checked:
                assert actual['steps'].get(sid) is True, ('legacy flag lost', wid, sid)
    old = {w['id']: w for w in before['plan']['workouts']}
    new = {w['id']: w for w in after['plan']['workouts']}
    assert set(new) == set(old), 'The migration must retain all stable IDs and deletions'
    for wid, workout in old.items():
        if (workout['date'] < '2026-12-11' or before['progress'].get(wid, {}).get('done') or
                wid in {'tpab-2026-12-23-a', 'tpab-2026-12-27-b', 'my-personal-v38-session'}):
            assert new[wid] == workout, ('protected workout changed', wid)
    assert 'tpab-2027-01-06-a' not in new
    assert all(w['date'] != '2026-12-23' for w in new.values()), 'Moved source date was refilled'
    assert after['plan']['revision'] == 6


def offer_update(page, server, current):
    server.release_directory = current.parent
    page.locator('#data-button').click()
    expect(page.locator('#app-check-button')).to_be_enabled(timeout=30000)
    page.locator('#app-check-button').click()
    expect(page.locator('#app-update-status')).to_have_attribute('data-status', 'available', timeout=30000)


def apply_update(page, release):
    with page.expect_navigation(wait_until='domcontentloaded', timeout=30000):
        page.locator('#app-apply-button').click()
    expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
    assert page.evaluate(WORKER_VERSION)['id'] == release['id']


def assert_layout(page):
    assert page.evaluate('() => document.documentElement.scrollWidth <= innerWidth+1')
    assert page.locator('#modal').evaluate('(el) => el.scrollWidth <= el.clientWidth+1')
    assert page.locator('#modal .modal-body').evaluate('(el) => el.scrollWidth <= el.clientWidth+1')


def check_new_ui_and_pdf(page, engine):
    for width in (390, 1440):
        page.set_viewport_size({'width': width, 'height': 900 if width == 1440 else 844})
        week(page)
        open_workout(page, 'tpab-2026-12-12-b')
        text = page.locator('#modal').inner_text()
        assert re.search(r'Klimmz[uü]g', text, re.I) and re.search(r'Band', text)
        assert page.locator('#detail-done').count() == 1
        assert page.locator('#modal [data-step], #modal input[type="checkbox"]').count() == 0
        assert_layout(page)
        page.screenshot(path=str(OUT / f'{engine}-v38-pullups-{width}.png'), full_page=True)
        close_dialog(page)
        week(page, '2026-12-14')
        open_workout(page, 'tpab-2026-12-19-b')
        text = page.locator('#modal').inner_text()
        assert re.search(r'Berg|Hill', text, re.I), 'The first hill session must be visible'
        assert re.search(r'4\s*[×x]', text), 'The first hill session starts with four repetitions'
        assert re.search(r'(?:0,04\s*km|40\s*m)', text), 'The first hill session uses forty-metre runs'
        assert re.search(r'(?:0,2(?:0)?\s*km|200\s*m)', text), 'Each hill run has its walking recovery'
        assert '3,46' in text, 'The total includes warm-up, hill runs, walking recoveries and cooldown'
        assert not re.search(r'8[-\s]*(?:Sek\.|Sekunden|s\b)', text), 'The migrated hill instructions must use distance'
        assert_layout(page)
        page.screenshot(path=str(OUT / f'{engine}-v38-hills-{width}.png'), full_page=True)
        close_dialog(page)
    page.locator('nav:visible [data-view="progress"]').click()
    page.locator('main [data-action="export"]').click()
    page.locator('input[name="pdf-layout"][value="checklist"]').check()
    page.locator('input[name="pdf-mode"][value="week"]').check()
    page.locator('#pdf-date').fill('2026-12-14')
    page.locator('#pdf-details').check()
    with page.expect_download() as download:
        page.locator('[data-action="export-pdf"]').click()
    path = OUT / f'{engine}-v38-hills-and-pullups.pdf'
    download.value.save_as(path)
    text = verify_pdf(path)
    assert re.search(r'Berg|Hill', text, re.I)
    assert re.search(r'Klimmz[uü]g', text, re.I)
    assert 'PRIVATE_V38' not in text, 'A printed plan must not include saved personal notes'
    close_dialog(page)
    page.locator('nav:visible [data-view="plan"]').click()


def run_real_upgrade(browser, engine, server, url, previous, current, release):
    server.release_directory = previous.parent
    context = context_for(browser)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        launch_old(page, url)
        seed_progress(page)
        second = context.new_page()
        second.on('pageerror', lambda error: errors.append(str(error)))
        launch_old(second, url)
        week(second)
        open_workout(second, 'tpab-2026-12-11-rest')
        original_note = 'PRIVATE_V38: Der alte zweite Tab bleibt offen.'
        second.locator('#workout-note').fill(original_note)
        wait_for_saved_note(page, 'tpab-2026-12-11-rest', original_note)
        second.evaluate("window.oldV37Document='still open'")
        # Preserve whitespace too: the snapshot must contain original bytes.
        page.evaluate("() => localStorage.setItem('pista.state.v1',JSON.stringify(JSON.parse(localStorage.getItem('pista.state.v1')),null,2))")
        before_raw = raw(page)
        before = json.loads(before_raw)
        offer_update(page, server, current)
        assert raw(page) == before_raw, 'Merely discovering an app update must not change data'
        assert second.evaluate('window.oldV37Document') == 'still open'
        apply_update(page, release)
        after = saved(page)
        assert_preserved(before, after)
        assert raw(page, REVISION_BACKUP) == before_raw
        assert raw(page, SNAPSHOT_KEY) == before_raw
        assert raw(page, 'pista.previous.v1') == 'Vorherige Importsicherung'
        assert raw(page, 'pista.plan-review.previous.r4') == 'Vorherige r4-Sicherung'
        assert raw(page, 'unrelated-v38-data') == 'Daten einer anderen Funktion'
        old_open = next(w for w in before['plan']['workouts'] if w['id'] == 'tpab-2026-12-12-b')
        new_open = next(w for w in after['plan']['workouts'] if w['id'] == old_open['id'])
        assert new_open != old_open, 'The first eligible strength workout was not updated'
        assert any('klimmz' in s['title'].lower() for s in new_open['steps'])
        passed(engine + ': real v3.7 update preserves history, completion, personal edits and exact original backups')

        expect(second.locator('#workout-note')).to_have_value(original_note)
        assert second.evaluate('window.oldV37Document') == 'still open'
        edited_note = 'PRIVATE_V38: Nach dem Update im alten Tab ergänzt.\nNichts verlieren.'
        second.locator('#workout-note').fill(edited_note)
        wait_for_saved_note(second, 'tpab-2026-12-11-rest', edited_note)
        wait_for_saved_note(page, 'tpab-2026-12-11-rest', edited_note)
        after_old_tab = saved(page)
        assert_preserved(before, after_old_tab, edited_note)
        assert after_old_tab['plan'] == after['plan'], 'The old tab stripped or downgraded the revised plan'
        assert raw(page, REVISION_BACKUP) == before_raw
        expect(second.locator('#app-update-banner')).to_be_visible(timeout=15000)
        close_dialog(second)
        with second.expect_navigation(wait_until='domcontentloaded', timeout=30000):
            second.locator('#app-update-banner-button').click()
        expect(second.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
        assert second.evaluate(WORKER_VERSION)['id'] == release['id']
        assert_preserved(before, saved(second), edited_note)
        passed(engine + ': a live old tab edits notes without forced reload, plan loss or migration backup overwrite')

        check_new_ui_and_pdf(page, engine)
        passed(engine + ': pullups and hills are readable at 390/1440px and in a downloaded A4 PDF')
        for target in (page, second):
            wait_for_settled_update(target)
        preserved = raw(page)
        context.set_offline(True)
        wait_for_page_condition(page, '() => navigator.onLine === false')
        page.reload()
        expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
        assert raw(page) == preserved, 'Offline reload changed stored data'
        assert_preserved(before, saved(page), edited_note)
        week(page)
        open_workout(page, 'tpab-2026-12-12-b')
        expect(page.locator('#workout-note')).to_have_value(before['progress']['tpab-2026-12-12-b']['note'])
        assert re.search(r'Klimmz[uü]g', page.locator('#modal').inner_text(), re.I)
        page.screenshot(path=str(OUT / f'{engine}-v38-offline.png'), full_page=True)
        assert not errors, errors
        passed(engine + ': the migrated plan, notes and completion survive an offline reload')
    except Exception:
        for index, target in enumerate(context.pages):
            try:
                target.screenshot(path=str(OUT / f'FAIL-{engine}-v38-upgrade-{index}.png'), full_page=True)
            except Exception:
                pass
        raise
    finally:
        context.close()
        server.release_directory = current.parent


def run_storage_failure(browser, engine, server, url, previous, current, release, kind):
    """Each failure mode starts from its own genuine v3.7 browser profile."""
    server.release_directory = previous.parent
    context = context_for(browser)
    context.add_init_script("""(() => {
        const original=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
            const failure=sessionStorage.getItem('v38-storage-failure');
            const denied=(failure==='snapshot'&&key==='pista.before-app-update.v1') ||
                (failure==='backup'&&key==='pista.plan-review.previous.r6') ||
                (failure==='primary'&&key==='pista.state.v1'&&JSON.parse(value).plan.revision===6);
            if(denied)throw new DOMException('Synthetic quota error','QuotaExceededError');
            return original.call(this,key,value);
        };
    })();""")
    page = context.new_page()
    try:
        launch_old(page, url)
        before_raw = seed_progress(page)
        before = json.loads(before_raw)
        page.evaluate('(kind) => sessionStorage.setItem("v38-storage-failure",kind)', kind)
        page.evaluate("window.storageFailureDocument='must stay open'")
        offer_update(page, server, current)
        if kind == 'snapshot':
            page.locator('#app-apply-button').click()
            expect(page.locator('#storage-warning')).to_be_visible()
            assert page.evaluate('window.storageFailureDocument') == 'must stay open'
            assert page.evaluate(WORKER_VERSION)['id'] == OLD_RELEASE_ID
            assert raw(page) == before_raw
            assert raw(page, REVISION_BACKUP) is None
            assert raw(page, SNAPSHOT_KEY) is None
            close_dialog(page)
        else:
            apply_update(page, release)
            expect(page.locator('#storage-warning')).to_be_visible()
            assert raw(page) == before_raw
            assert saved(page)['plan']['revision'] == 4
            assert raw(page, SNAPSHOT_KEY) == before_raw
            if kind == 'backup':
                assert raw(page, REVISION_BACKUP) is None
            else:
                assert raw(page, REVISION_BACKUP) == before_raw
        with page.expect_download() as download:
            page.locator('#storage-warning [data-action="backup"]').click()
        backup = json.loads(Path(download.value.path()).read_text())['state']
        for wid, progress in before['progress'].items():
            for key in ('done', 'note', 'completedAt'):
                assert backup['progress'][wid][key] == progress[key], (kind, wid, key)
        assert raw(page, 'pista.previous.v1') == 'Vorherige Importsicherung'
        page.screenshot(path=str(OUT / f'{engine}-v38-{kind}-failure-protected.png'), full_page=True)
        page.evaluate("sessionStorage.removeItem('v38-storage-failure')")
        if kind == 'snapshot':
            # The worker is still waiting. Recover through the same visible
            # control without wiping storage, caches or the old application.
            page.locator('#data-button').click()
            expect(page.locator('#app-apply-button')).to_be_visible()
            apply_update(page, release)
        else:
            page.reload()
            expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
        expect(page.locator('#storage-warning')).to_be_hidden()
        assert_preserved(before, saved(page))
        assert raw(page, REVISION_BACKUP) == before_raw
        passed(engine + f': {kind} write failure keeps original data exportable and retries safely')
    except Exception:
        try:
            page.screenshot(path=str(OUT / f'FAIL-{engine}-v38-{kind}-failure.png'), full_page=True)
        except Exception:
            pass
        raise
    finally:
        context.close()
        server.release_directory = current.parent


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='pista-v38-real-upgrade-') as directory:
        previous, current, release = prepare_releases(Path(directory))
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), ReleaseHandler)
        server.release_directory = previous.parent
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/Pista/index.html#plan'
        try:
            with sync_playwright() as playwright:
                for engine in ('chromium', 'webkit'):
                    browser = getattr(playwright, engine).launch(headless=True)
                    try:
                        run_real_upgrade(browser, engine, server, url, previous, current, release)
                        for kind in ('snapshot', 'backup', 'primary'):
                            run_storage_failure(browser, engine, server, url, previous, current, release, kind)
                    finally:
                        browser.close()
        except Exception:
            (OUT / 'update-v38-failure.txt').write_text(traceback.format_exc())
            raise
        finally:
            server.shutdown()
            server.server_close()
            (OUT / 'update-v38-results.json').write_text(json.dumps({
                'passed': len(results), 'checks': results,
                'oldCommit': '80d8ab0b8204c51932a41a996fc0b61ea02695ef',
                'oldRelease': OLD_RELEASE_ID, 'newRelease': release['id'],
                'testDate': '2026-12-10', 'timezone': 'Europe/Berlin',
            }, ensure_ascii=False, indent=2))
    print(f'ALL {len(results)} V3.8 UPGRADE CHECKS PASSED', flush=True)
