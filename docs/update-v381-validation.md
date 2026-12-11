# Pista 3.8.1 – Aktualisieren mit einem Klick

Datum: 11.12.2026 · Planrevision 5 bleibt erhalten

Geprüfter App-Release: `6be3c6b84af069afa2e32b8c8f01c8be6b1511ebb9ae76c3d1512bfa9ad3e35b`.

## Änderung

Der sichtbare Button **Aktualisieren** sucht, lädt und übernimmt eine neue Version in einer Aktion. Die App sichert den gespeicherten Stand automatisch vor Beginn und unmittelbar vor dem Neuladen. Haken, Abschlusszeitpunkte, Notizen und bestehende Sicherungen verwenden weiterhin dieselben Speicherplätze. Trainingsplan, Migrationen, App-Adresse und installierte App-Identität werden durch diesen Fix nicht verändert.

Die Updateprüfung hängt nicht mehr ausschließlich von der Versionsdatei ab. Ein vollständig verifizierter wartender Worker kann auch bei einer nicht erreichbaren Statusdatei übernommen werden. Verlorene Worker-Antworten und vorübergehende Bereitstellungskonflikte werden innerhalb derselben Aktion erneut geprüft. Die Aktivierung wird anhand der exakten Ziel-Release-ID bestätigt, auch ohne `controllerchange`. Andere offene Fenster werden nicht automatisch neu geladen.

Die Mehrtab-Prüfung in WebKit reproduzierte außerdem einen blockierenden Aktivierungsstatus: Registrierung und Updateprüfung waren nach 189 ms abgeschlossen, der bereits kontrollierende Worker blieb jedoch beim Aufräumen in `activating`. Die App wartet dafür jetzt nicht mehr auf ein zusätzliches Zustandsereignis, sondern prüft seine Versionsantwort. Eine aktuelle Oberfläche über einem alten Netzwerk-Cache aktiviert weiterhin ihren wartenden neuen Worker, auch wenn dessen Release-ID schon der Oberfläche entspricht.

## Zehn unabhängige Update-Regressionen vor dem Push

`tests/pwa-update.test.js` enthält die folgenden Fälle. Gegen den unveränderten veröffentlichten Stand `fcc2d09` scheitern acht; mit der Korrektur bestehen alle zehn.

| Nr. | Prüfung |
| --- | --- |
| 1 | Ein Klick entdeckt eine erst nach dem App-Start bereitgestellte Version. |
| 2 | Eine unerreichbare Versionsdatei blockiert kein verifiziertes Update. |
| 3 | Hintergrundprüfungen aktivieren nichts und lesen keinen Trainingsspeicher. |
| 4 | Eine laufende Installation wird abgewartet. |
| 5 | Eine verlorene erste Worker-Antwort wird erneut angefordert. |
| 6 | Das Update schließt auch ohne `controllerchange` ab. |
| 7 | Wiederholte Klicks führen zu einer Aktivierung, Sicherung und Neuladung. |
| 8 | Der letzte Notizstand wird vor dem Reload geprüft; ein echter Speicherfehler blockiert ihn. |
| 9 | Ein bereits vollständig geladenes Update lässt sich offline übernehmen. |
| 10 | Ein vorübergehender Versionskonflikt wird innerhalb desselben Klicks erneut geprüft. |

Zusätzlich verhindern zwei Tests Rückschritte auf ältere Worker, ein Test prüft den alten Netzwerk-Cache und drei Tests den bereits oder während der Prüfung kontrollierenden Worker im Zustand `activating`. Der vollständige Node-Lauf besteht vor dem Push mit **130 Tests und 0 Fehlern**. Syntax, Release-Dateihashes und `git diff --check` sind ebenfalls geprüft.

## Browser- und Veröffentlichungsgate

Die neue Suite `tests/pwa_single_click_browser_test.py` prüft fünf Szenarien jeweils in Chromium und WebKit: tatsächlicher veröffentlichter Vorgänger 3.7, tatsächlicher Vorgänger 3.8, Suche direkt durch den Aktualisieren-Klick, HTTP 503 der Statusdatei sowie verlorene Antwort und Aktivierungsmeldung. Sie zählt genau einen Updateklick und einen automatischen Reload und prüft Haken, Notizen, Original-Snapshot und anschließende Offline-Nutzung. Separate Prüf-, Backup-, Installations- oder Zurücksetzen-Klicks sowie Speicherlöschung und Unregister sind ausgeschlossen.

Der vollständige GitHub-Gate führt 57 allgemeine App-/Speicher-/PDF-/Updateprüfungen, 4 Laufprüfungen, 8 Übungshilfeprüfungen, 6 Intervals-Oberflächenprüfungen, 14 historische 3.7-Upgradeprüfungen und 10 neue Ein-Klick-Szenarien aus. Die JSON-Berichte, Logs und Screenshots werden als `pista-test-evidence` gespeichert. `pwa-single-click-results.json` und `update-v38-results.json` enthalten die tatsächlich geprüfte Release-ID. Der Hauptbranch wird vor der Veröffentlichung auf `gh-pages` geprüft; danach vergleicht `tests/wait_for_pages.py` alle 21 ausgelieferten Dateien mit dem freigegebenen Stand.

Umgebung: Node 24.24.0, Playwright 1.64.1, Chromium 156.0.8078.4 und WebKit 27.2. Browserprüfungen verwenden isolierte synthetische Daten. Es wurde kein Zugriff auf das persönliche Gerät oder den dort gespeicherten Trainingsstand behauptet.
