# Pista 3.8 – Prüfprotokoll vor Veröffentlichung

Datum: 10.12.2026 · Trainingsänderungen ab 11.12.2026 · Planrevision 5

## Ergebnis

**Alle Prüfungen vor dem ersten Push bestanden.** 114 Node-Tests und 89 Browserprüfungen, einschließlich zehn gesondert nummerierter Dezember-Regressionstests. JavaScript-Syntax, Release-Dateihashes und `git diff --check` sind ebenfalls erfolgreich.

Geprüfter App-Release: `87b6d902efad43c47ddba1decf0cc1b57226d502197e3b58a3cd861c5a2cfcae`.

Ausgangsversion: veröffentlichte Pista 3.7.0 aus Commit `80d8ab0b8204c51932a41a996fc0b61ea02695ef`, Planrevision 4. Das unabhängige Release-Archiv wird vor jedem Update-Test anhand seines SHA-256 und seiner ursprünglichen Asset-Hashes geprüft.

## Die zehn gesonderten Tests

| Nr. | Prüfung | Ergebnis |
| --- | --- | --- |
| 1 | Stichtag 11.12., unveränderte Historie, IDs und Kalenderfenster | Bestanden |
| 2 | Zwei Klimmzugtermine, leichtere zweite Einheit und bedingte Progression | Bestanden |
| 3 | Genau drei Bergtermine, Ein-/Auslaufen und vollständige Erholung | Bestanden |
| 4 | Übrige Laufintervalle, Dauerläufe und Technik-Erklärungen bleiben erhalten | Bestanden |
| 5 | Migration des veröffentlichten Revisionsstands 4 ohne Datenmutation | Bestanden |
| 6 | Erledigte vergangene/zukünftige Einheiten, Ruhetage, Notizen und Zeitstempel | Bestanden |
| 7 | Persönliche Änderungen, Verschiebungen, Löschungen und Metadaten | Bestanden |
| 8 | Späteres Installieren und Schutz vergangener offener Tage | Bestanden |
| 9 | Revision 3 sowie gemischte alte Planbestände | Bestanden |
| 10 | Backup/Wiederherstellung, Idempotenz und fremde/neuere Pläne | Bestanden |

Reproduzierbar mit `npm run test:update`; diese zehn Tests sind zugleich Bestandteil von `npm test`.

## Browserprüfungen

| Testsuite | Bestandene Prüfungen |
| --- | ---: |
| Bestehende App-, Speicher-, PDF-, Installations- und historische Updateprüfungen | 57 |
| Laufdarstellung und Migration | 4 |
| Übungshilfe, Bedienung und PDFs | 8 |
| Intervals.icu-Oberfläche mit abgefangenen Test-API-Aufrufen | 6 |
| Echtes 3.7→3.8-Update einschließlich Fehlerfällen | 14 |
| **Gesamt** | **89** |

Die 14 neuen Updateprüfungen verwenden in Chromium und WebKit jeweils sieben Szenarien: tatsächlicher Service-Worker-Wechsel; Weiterbearbeiten im alten offenen Tab; mobile/ Desktopdarstellung und heruntergeladenes PDF; Offline-Neuladen; Fehlschlag des Vor-Update-Snapshots; Fehlschlag des Migrationsbackups; Fehlschlag des Primärschreibens. Der ursprüngliche gespeicherte Text wird exakt verglichen. Auch bestehende Import-/Revisionssicherungen bleiben erhalten. Die allgemeine Suite schließt einen vollständigen Browserneustart ein.

## Umgebung und Nachweisgrenze

Node 24.22.3; Playwright 1.64.1; Chromium 156.0.8078.4; WebKit 27.2; pypdf 6.1.1; PyMuPDF 1.26.5. Die Python-Abhängigkeiten entsprechen `requirements-test.txt`. Alle Browserdaten sind isolierte synthetische Testdaten, keine ausgelesenen persönlichen Daten der Athletin. Intervals.icu-API-Aufrufe werden in den Tests lokal abgefangen; der Datentransfer auf eine physische Apple Watch wurde nicht behauptet.

Die Ergebnisse belegen den geprüften Updateweg. Sie ersetzen keinen Zugriff auf die ausschließlich auf ihrem Gerät vorhandenen echten Daten. Das Update verwendet weiterhin denselben App-Pfad und denselben Hauptspeicher. Die GitHub-Prüfung und die Prüfung aller veröffentlichten Release-Dateien erfolgen zusätzlich nach dem Push.
