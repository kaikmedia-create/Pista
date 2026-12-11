"""One-click, in-place PWA upgrades on real Chromium and WebKit.

Each case starts in an isolated browser context with synthetic training data.
Published 3.7/3.8 fixtures retain their actual old updater; the synthetic 0.0.1
release exercises the new button from a settled, previously-current app. No
case clicks a separate update check, reloads manually, clears data, reinstalls,
or asks for a manual backup to complete its upgrade.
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
import tarfile
import tempfile
import threading
import traceback
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from pwa_browser_test import ReleaseHandler, WORKER_VERSION, make_releases, wait_for_page_condition


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'test-results'
STATE_KEY = 'pista.state.v1'
SNAPSHOT_KEY = 'pista.before-app-update.v1'
V37_ARCHIVE_SHA256 = '90e1e2ba034159f215163c62551a216cd9b8c428c87435a46c8e1dd90ee787ea'
V37_RELEASE = '54d799758dd872eff9d44e84af4a19322cec7d7f53921de5e4bb21a535bdeff3'
V38_COMMIT = '0c58be7'
CLOCK = """(() => {
    const OriginalDate=Date, now=OriginalDate.parse('2026-12-11T12:00:00+01:00');
    globalThis.Date=class extends OriginalDate {
        constructor(...args){super(...(args.length?args:[now]));}
        static now(){return now;}
    };
})();"""

# Observe interactions and destructive operations across the automatic reload.
# This does not substitute fake storage, update responses or worker states.
AUDIT = """(() => {
    const key='test.single-click.audit';
    const nativeSet=Storage.prototype.setItem;
    const count=name=>{
        const values=JSON.parse(sessionStorage.getItem(key)||'{}');
        values[name]=(values[name]||0)+1;
        nativeSet.call(sessionStorage,key,JSON.stringify(values));
    };
    document.addEventListener('click',event=>{
        const button=event.target.closest('button');
        if(!button)return;
        if(['app-apply-button','app-update-banner-button'].includes(button.id))count('applyClicks');
        if(button.id==='app-check-button')count('checkClicks');
        if(button.dataset.action==='backup')count('backupClicks');
        if(button.dataset.action==='install-app')count('installClicks');
        if(button.dataset.action==='reset-dialog')count('resetClicks');
    },true);
    const remove=Storage.prototype.removeItem,clear=Storage.prototype.clear;
    Storage.prototype.removeItem=function(key){
        if(this===localStorage&&key==='pista.state.v1')count('stateRemovals');
        return remove.call(this,key);
    };
    Storage.prototype.clear=function(){
        if(this===localStorage)count('localClears');
        return clear.call(this);
    };
    if(globalThis.ServiceWorkerRegistration){
        const unregister=ServiceWorkerRegistration.prototype.unregister;
        ServiceWorkerRegistration.prototype.unregister=function(){count('unregisters');return unregister.call(this);};
    }
    if(navigator.serviceWorker)navigator.serviceWorker.addEventListener('controllerchange',event=>{
        if(sessionStorage.getItem('test.single-click.drop-controller')==='yes'){
            count('droppedControllerEvents');event.stopImmediatePropagation();
        }
    },{capture:true});
    window.addEventListener('beforeinstallprompt',event=>{
        if(event.isTrusted){event.preventDefault();event.stopImmediatePropagation();}
    },{capture:true});
})();"""

# Fault fixture only: lose one actual worker reply after activation. All install
# verification, cache writes, state transitions and later replies stay real.
LOST_REPLY = """
let singleClickFixtureActivated=false,singleClickFixtureDropped=false;
self.addEventListener('activate',()=>{singleClickFixtureActivated=true;});
self.addEventListener('message',event=>{
  if(event.data?.type==='TEST_SINGLE_CLICK_FAULTS')event.ports?.[0]?.postMessage({dropped:singleClickFixtureDropped});
  if(event.data?.type==='GET_VERSION'&&singleClickFixtureActivated&&!singleClickFixtureDropped){
    singleClickFixtureDropped=true;event.stopImmediatePropagation();
  }
});
"""


class OneClickHandler(ReleaseHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        self.server.requests.append(path)
        if self.server.fail_metadata and path.endswith('/version.json'):
            self.server.failed_metadata += 1
            self.send_response(503)
            self.send_header('Content-Type', 'text/plain')
            self.end_headers()
            self.wfile.write(b'Metadata temporarily unavailable; worker assets are reachable.')
            return
        return super().do_GET()


def verify_release(directory, version=None):
    release = json.loads((directory / 'version.json').read_text())
    if version:
        assert release['version'] == version, (directory, release['version'], version)
    for relative, digest in release['assets'].items():
        assert hashlib.sha256((directory / relative).read_bytes()).hexdigest() == digest, relative
    return release


def restore_v37(parent):
    archive = ROOT / 'tests/fixtures/pista-v37-release.tar.gz'
    assert hashlib.sha256(archive.read_bytes()).hexdigest() == V37_ARCHIVE_SHA256
    target = parent / 'published-v37' / 'Pista'
    with tarfile.open(archive, 'r:gz') as source:
        for member in source.getmembers():
            relative = Path(member.name)
            assert not relative.is_absolute() and '..' not in relative.parts
            if member.isdir():
                continue
            assert member.isfile()
            path = target / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(source.extractfile(member).read())
    assert verify_release(target, '3.7.0')['id'] == V37_RELEASE
    return target


def restore_v38(parent):
    def read(path):
        return subprocess.run(['git', 'show', V38_COMMIT + ':' + path], cwd=ROOT,
                              capture_output=True, check=True).stdout
    release = json.loads(read('version.json'))
    target = parent / 'published-v38' / 'Pista'
    for relative in set(release['assets']) | {'version.js', 'version.json', 'sw.js'}:
        path = target / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(read(relative))
    verify_release(target, '3.8.0')
    return target


def prepare_releases(parent):
    roots, previous_release, release = make_releases(ROOT, parent)
    assert release['version'] == '3.8.2', 'Run release:build for 3.8.2 before these tests'
    verify_release(roots['current'], '3.8.2')
    roots['v37'] = restore_v37(parent)
    roots['v38'] = restore_v38(parent)
    roots['fault'] = parent / 'fault-current' / 'Pista'
    shutil.copytree(roots['current'], roots['fault'])
    worker = roots['fault'] / 'sw.js'
    worker.write_text(LOST_REPLY + worker.read_text())
    subprocess.run(['node', 'scripts/build-release.mjs'], cwd=roots['fault'],
                   capture_output=True, text=True, check=True)
    verify_release(roots['fault'], '3.8.2')
    return roots


def raw(page, key=STATE_KEY):
    return page.evaluate('(key) => localStorage.getItem(key)', key)


def close_dialog(page):
    page.locator('#modal [data-action="close"]').click()


def settle_startup(page):
    page.locator('#data-button').click()
    expect(page.locator('#app-update-status')).to_have_attribute('data-status', 'current', timeout=45000)
    close_dialog(page)


def seed_progress(page):
    for week, wid, note, done in [
        ('2026-12-07', 'tpab-2026-12-09-a', 'Erledigter Lauf: Ä, Ö, ß.\nZweite Zeile 🏃', True),
        ('2026-12-07', 'tpab-2026-12-10-s', 'Die Kraftnotiz bleibt.', True),
        ('2026-12-07', 'tpab-2026-12-11-rest', 'Auch der Ruhetag bleibt abgehakt.', True),
        ('2026-12-14', 'tpab-2026-12-17-s', 'Bereits erledigter künftiger Termin.', True),
        ('2026-12-14', 'tpab-2026-12-19-b', 'Offene Einheit mit vorhandener Notiz.', False),
    ]:
        page.locator(f'[data-action="tracker-week"][data-date="{week}"]').click()
        page.locator(f'[data-action="open"][data-id="{wid}"]').click()
        page.locator('#workout-note').fill(note)
        if done:
            page.locator('#detail-done').click()
        close_dialog(page)
    page.evaluate("""async () => {
        localStorage.setItem('test.unrelated.state','Unrelated data stays');
        localStorage.setItem('pista.previous.v1','Existing import backup stays');
        const cache=await caches.open('test-unrelated-cache');
        await cache.put(new URL('/unrelated-marker',location.href),new Response('kept'));
    }""")
    return raw(page)


def assert_preserved(before, after):
    assert before['plan']['id'] == after['plan']['id']
    assert [w['id'] for w in before['plan']['workouts']] == [w['id'] for w in after['plan']['workouts']]
    old_workouts = {w['id']: w for w in before['plan']['workouts']}
    new_workouts = {w['id']: w for w in after['plan']['workouts']}
    for wid, progress in before['progress'].items():
        for key in ('done', 'note', 'completedAt'):
            assert after['progress'][wid][key] == progress[key], (wid, key)
        for key, value in progress.get('steps', {}).items():
            if value:
                assert after['progress'][wid]['steps'].get(key) is True
        if progress['done']:
            assert old_workouts[wid] == new_workouts[wid], ('completed workout changed', wid)


def assert_one_click_audit(page):
    audit = page.evaluate("() => JSON.parse(sessionStorage.getItem('test.single-click.audit')||'{}')")
    assert audit.get('applyClicks') == 1, audit
    for key in ('checkClicks', 'backupClicks', 'installClicks', 'resetClicks', 'stateRemovals', 'localClears', 'unregisters'):
        assert audit.get(key, 0) == 0, (key, audit)
    return audit


def assert_fault_consumed(page):
    result = page.evaluate("""async () => new Promise(resolve=>{
        const channel=new MessageChannel(),timer=setTimeout(()=>resolve(null),3000);
        channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data);};
        navigator.serviceWorker.controller.postMessage({type:'TEST_SINGLE_CLICK_FAULTS'},[channel.port2]);
    })""")
    assert result and result['dropped'] is True, result
    audit = assert_one_click_audit(page)
    assert audit.get('droppedControllerEvents', 0) >= 1, audit


def capture_failure(page, engine, case, server, navigations, errors, old_release, new_release):
    """Bounded, read-only postmortem; never retry the failed user action.

    Worker probes send only existing version/fault-report messages. They do not
    register, update, activate, reload, clear storage, or repair the fixture.
    Capture fault state before version probes, because an unconsumed fault may
    intentionally discard the first later version reply.
    """
    diagnostic = {
        'engine': engine, 'case': case, 'traceback': traceback.format_exc(),
        'expectedOldRelease': old_release, 'expectedNewRelease': new_release,
        'navigations': list(navigations), 'pageErrors': list(errors),
        'failedMetadataRequests': server.failed_metadata,
        'recentServerRequestPaths': server.requests[-120:],
    }
    try:
        diagnostic['page'] = page.evaluate("""async () => {
            const bounded=(promise,ms=1200)=>Promise.race([
                promise.catch(error=>({error:String(error)})),
                new Promise(resolve=>setTimeout(()=>resolve({timeoutMs:ms}),ms))
            ]);
            const request=(worker,type,ms)=>new Promise(resolve=>{
                if(!worker){resolve(null);return;}
                const channel=new MessageChannel();let done=false;
                const finish=value=>{
                    if(done)return;done=true;clearTimeout(timer);
                    channel.port1.close();channel.port2.close();resolve(value);
                };
                const timer=setTimeout(()=>finish({timeoutMs:ms}),ms);
                channel.port1.onmessage=event=>finish(event.data);
                try{worker.postMessage({type},[channel.port2]);}
                catch(error){finish({error:String(error)});}
            });
            const readJSON=key=>{try{return JSON.parse(sessionStorage.getItem(key)||'null');}catch{return 'unreadable';}};
            const status=document.querySelector('#app-update-status');
            const apply=document.querySelector('#app-apply-button');
            const warning=document.querySelector('#storage-warning');
            const snapshot={
                url:location.href,online:navigator.onLine,visibility:document.visibilityState,
                readyState:document.readyState,release:globalThis.PISTA_RELEASE&&{
                    id:globalThis.PISTA_RELEASE.id,version:globalThis.PISTA_RELEASE.version},
                updateStatus:status&&{status:status.dataset.status,text:status.textContent},
                applyButton:apply&&{hidden:apply.hidden,disabled:apply.disabled,text:apply.textContent},
                saveStatus:document.querySelector('#save-status')?.textContent,
                storageWarning:warning&&{hidden:warning.hidden,text:warning.textContent},
                audit:readJSON('test.single-click.audit'),
                dropControllerFlag:sessionStorage.getItem('test.single-click.drop-controller'),
                hasPrimaryState:localStorage.getItem('pista.state.v1')!==null,
                hasUpdateSnapshot:localStorage.getItem('pista.before-app-update.v1')!==null
            };
            const registration=await bounded(navigator.serviceWorker.getRegistration(),1500);
            if(!registration||registration.timeoutMs||registration.error){
                snapshot.registration=registration;return snapshot;
            }
            const controller=navigator.serviceWorker.controller;
            snapshot.registration={scope:registration.scope,updateViaCache:registration.updateViaCache};
            snapshot.workers=await bounded(Promise.all(
                [['controller',controller],['active',registration.active],['waiting',registration.waiting],['installing',registration.installing]]
                .map(async ([role,worker])=>{
                    if(!worker)return {role,worker:null};
                    const value={role,state:worker.state,scriptURL:worker.scriptURL,isController:worker===controller};
                    value.fault=await request(worker,'TEST_SINGLE_CLICK_FAULTS',500);
                    value.version=await request(worker,'GET_VERSION',1200);
                    value.stateAfterProbe=worker.state;return value;
                })
            ),2200);
            return snapshot;
        }""")
    except Exception as error:
        diagnostic['diagnosticError'] = str(error)
    try:
        page.screenshot(path=str(OUT / f'FAIL-{engine}-single-click-{case}.png'), full_page=True, timeout=3000)
    except Exception as error:
        diagnostic['screenshotError'] = str(error)
    path = OUT / f'FAIL-{engine}-single-click-{case}-diagnostic.json'
    path.write_text(json.dumps(diagnostic, ensure_ascii=False, indent=2))
    print('ONE-CLICK FAILURE DIAGNOSTIC:', json.dumps(diagnostic, ensure_ascii=False), flush=True)


def run_case(browser, engine, case, roots, server, url):
    automatic = case in ('published-v37', 'published-v38')
    previous = roots['v37' if case == 'published-v37' else 'v38' if case == 'published-v38' else 'previous']
    current = roots['fault' if case == 'lost-activation-signals' else 'current']
    old_release, new_release = verify_release(previous), verify_release(current)
    server.release_directory = previous.parent
    server.fail_metadata = False
    server.failed_metadata = 0
    server.requests = []
    context = browser.new_context(viewport={'width': 390, 'height': 844}, locale='de-DE',
                                  timezone_id='Europe/Berlin', reduced_motion='reduce', accept_downloads=True)
    context.add_init_script(CLOCK)
    context.add_init_script(AUDIT)
    page = context.new_page()
    errors, downloads, navigations = [], [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('download', lambda download: downloads.append(download.suggested_filename))
    try:
        page.goto(url)
        expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
        wait_for_page_condition(page, '() => Boolean(navigator.serviceWorker.controller)')
        settle_startup(page)
        assert page.evaluate(WORKER_VERSION)['id'] == old_release['id']
        before_raw = seed_progress(page)
        before = json.loads(before_raw)
        page.on('framenavigated', lambda frame: navigations.append(frame.url) if frame == page.main_frame else None)

        if automatic:
            # A real connectivity event invokes the historical app's automatic
            # check. There is no separate "check" click or manual page reload.
            context.set_offline(True)
            wait_for_page_condition(page, '() => navigator.onLine === false')
            server.release_directory = current.parent
            context.set_offline(False)
            expect(page.locator('#app-update-banner')).to_be_visible(timeout=45000)
            button = page.locator('#app-update-banner-button')
        else:
            # Start with a genuinely settled "current" app, then publish. The
            # single button itself must discover, install, activate and reload.
            page.locator('#data-button').click()
            expect(page.locator('#app-update-status')).to_have_attribute('data-status', 'current')
            button = page.locator('#app-apply-button')
            expect(button).to_be_visible()
            expect(button).to_have_text('Aktualisieren')
            server.release_directory = current.parent
            server.fail_metadata = case == 'metadata-unavailable'
            if case == 'lost-activation-signals':
                page.evaluate("sessionStorage.setItem('test.single-click.drop-controller','yes')")

        assert raw(page) == before_raw
        assert navigations == [], 'The app must not reload before the user applies the update'
        expect(button).to_be_enabled(timeout=45000)
        with page.expect_navigation(wait_until='domcontentloaded', timeout=45000):
            button.click()
        expect(page.locator('.plan-intro h2')).to_have_text('Dein Plan bis Januar')
        wait_for_page_condition(page, '() => globalThis.PISTA_RELEASE?.id === ' + json.dumps(new_release['id']))
        assert page.evaluate(WORKER_VERSION)['id'] == new_release['id']
        assert json.loads(raw(page))['plan']['revision'] == 6
        assert_preserved(before, json.loads(raw(page)))
        assert raw(page, SNAPSHOT_KEY) == before_raw, 'The automatic snapshot must preserve the exact pre-update data'
        if case == 'published-v37':
            assert raw(page, 'pista.plan-review.previous.r6') == before_raw
        assert raw(page, 'pista.previous.v1') == 'Existing import backup stays'
        assert raw(page, 'test.unrelated.state') == 'Unrelated data stays'
        assert page.evaluate("async () => (await caches.keys()).includes('test-unrelated-cache')")
        audit = assert_one_click_audit(page)
        assert not downloads, 'No manual backup or other download is required'
        if case == 'metadata-unavailable':
            assert server.failed_metadata >= 1, 'The metadata failure must actually occur'
            assert '/Pista/sw.js' in server.requests, 'The real worker must remain reachable'
        if case == 'lost-activation-signals':
            assert_fault_consumed(page)

        # Finish background checks before going offline; this is observation,
        # never another check/apply click. Then continue editing in the same page.
        page.locator('#data-button').click()
        expect(page.locator('#app-update-status')).to_have_attribute('data-status', re.compile(r'^(current|error)$'), timeout=45000)
        close_dialog(page)
        context.set_offline(True)
        wait_for_page_condition(page, '() => navigator.onLine === false')
        page.locator('[data-action="tracker-week"][data-date="2026-12-14"]').click()
        page.locator('[data-action="open"][data-id="tpab-2026-12-19-b"]').click()
        expect(page.locator('#workout-note')).to_have_value('Offene Einheit mit vorhandener Notiz.')
        offline_note = 'Nach dem Update offline ergänzt: alles bleibt erhalten.'
        page.locator('#workout-note').fill(offline_note)
        assert json.loads(raw(page))['progress']['tpab-2026-12-19-b']['note'] == offline_note
        assert page.evaluate("async () => (await fetch('./index.html')).status") == 200
        assert len(navigations) == 1, ('Expected exactly one app-initiated reload', navigations)
        assert_one_click_audit(page)
        assert not errors, errors
        page.screenshot(path=str(OUT / f'{engine}-single-click-{case}.png'), full_page=True)
        return {'engine': engine, 'case': case, 'status': 'passed', 'oldVersion': old_release['version'],
                'oldRelease': old_release['id'], 'newRelease': new_release['id'],
                'applyClicks': audit['applyClicks'], 'reloads': len(navigations),
                'manualChecks': 0, 'manualBackups': 0, 'offlineContinued': True}
    except Exception:
        capture_failure(page, engine, case, server, navigations, errors, old_release, new_release)
        raise
    finally:
        context.close()
        server.fail_metadata = False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--engine', action='append', choices=('chromium', 'webkit'))
    parser.add_argument('--case', action='append', choices=('published-v37', 'published-v38', 'single-click-discovery', 'metadata-unavailable', 'lost-activation-signals'))
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True)
    results, failures = [], []
    with tempfile.TemporaryDirectory(prefix='pista-single-click-') as directory:
        roots = prepare_releases(Path(directory))
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), OneClickHandler)
        server.release_directory = roots['previous'].parent
        server.fail_metadata = False
        server.failed_metadata = 0
        server.requests = []
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/Pista/index.html#plan'
        try:
            with sync_playwright() as playwright:
                for engine in args.engine or ('chromium', 'webkit'):
                    with getattr(playwright, engine).launch(headless=True) as browser:
                        for case in args.case or ('published-v37', 'published-v38', 'single-click-discovery', 'metadata-unavailable', 'lost-activation-signals'):
                            try:
                                result = run_case(browser, engine, case, roots, server, url)
                                results.append(result)
                                print('PASS:', engine, case, flush=True)
                            except Exception:
                                failure = {'engine': engine, 'case': case, 'traceback': traceback.format_exc()}
                                failures.append(failure)
                                print('FAIL:', engine, case, failure['traceback'], flush=True)
        finally:
            server.shutdown()
            server.server_close()
            (OUT / 'pwa-single-click-results.json').write_text(json.dumps({
                'passed': len(results), 'failed': len(failures), 'checks': results, 'failures': failures,
                'sourceRelease': verify_release(roots['current'])['id'],
                'sourceVersion': verify_release(roots['current'])['version'],
                'testDate': '2026-12-11', 'timezone': 'Europe/Berlin',
            }, ensure_ascii=False, indent=2))
    assert not failures, f'{len(failures)} one-click update scenarios failed; see test-results/pwa-single-click-results.json'
    print(f'ALL {len(results)} ONE-CLICK PWA SCENARIOS PASSED', flush=True)


if __name__ == '__main__':
    main()
