# Wiederherstellungstest Dezember 2026 – Protokoll (KAN-405)

Vertrag Anlage 3, Abschnitt 6.3 (Wiederherstellung binnen 8 Stunden Servicezeit) und 6.5 (mindestens ein Wiederherstellungstest pro Jahr mit Dokumentation). Ablauf nach `docs/Wiederherstellungstest.md`, Prüfskript `scripts/restore-test.sql`.

## Ergebnis

**Bestanden.** Die Tagessicherung der Produktion ließ sich in ein getrenntes Projekt zurückspielen; die Datenbank war rund 14 Minuten nach dem Start lauffähig (Anforderung: 8 Stunden). Aufbau und Daten stimmen mit der Produktion zum Zeitpunkt der Sicherung überein, alle Abweichungen sind durch die Arbeit seit der Sicherung erklärt. Die Produktion wurde nur gelesen.

| | |
| --- | --- |
| Datum des Tests | 10.12.2026 |
| Durchgeführt von | Jörgen Vöhringer (Start im Supabase-Dashboard), Claude (Abgleich über die Supabase-Verbindung) |
| Quelle | Projekt „Software112“ (`zwcsgnemijkpyxrqykul`, eu-west-1) |
| Sicherung vom | 03.12.2026, 02:27:42 (Tagessicherung) |
| Ziel | neues Projekt `software112-restoretest-2026-12` (`mpjdpwgwkatahavbzinj`, eu-west-1) – über „Restore to a New Project“ |
| Speicher (Storage) | nicht Teil der Sicherung, siehe unten |

### Welche Sicherung

Gewählt wurde versehentlich die älteste Sicherung der Liste (03.12.2026) statt der jüngsten. Für den Test ist das ohne Belang; es zeigt zusätzlich, dass auch die älteste aufbewahrte Sicherung brauchbar ist. Die Liste im Dashboard reichte am Testtag bis zur Sicherung vom 10.12.2026, 02:27:28 – die täglichen Sicherungen laufen also (Auskunft Jörgen, Aufbewahrung 7 Tage). Die laufende Archivierung der Produktion arbeitete am Testtag ohne Fehler (`pg_stat_archiver`: letzte Archivierung 15:20, 0 Fehlschläge).

## Dauer

Zeiten in Wiener Zeit, 10.12.2026.

| Schritt | Zeit |
| --- | --- |
| Start der Wiederherstellung im Dashboard | ca. 15:20 |
| Neues Projekt angelegt (laut Supabase) | 15:21:48 |
| Datenbank gestartet (`pg_postmaster_start_time`) | 15:25:43 |
| Projekt meldet „ACTIVE_HEALTHY“, erste Abfrage erfolgreich | spätestens 15:34:26 (um 15:25 noch „RESTORING“; dazwischen nicht geprüft) |
| **Dauer bis lauffähig** | **höchstens rund 14 Minuten** |

Die Datenbank ist mit 72 MB klein; die Dauer wächst mit der Datenmenge. Für einen echten Notfall kommen dazu: Entscheidung und Start, Umstellen der Umgebungsvariablen in Vercel auf das neue Projekt (URL, Schlüssel), Auth-Einstellungen und Dateispeicher (siehe Notfallplan). Diese Schritte waren nicht Teil dieses Tests.

## Abgleich der Kennzahlen

`scripts/restore-test.sql` auf beiden Projekten, Produktion um 15:23 und 15:35, Testprojekt um 15:34.

| Kennzahl | Wiederhergestellt (Stand 03.12.) | Produktion (10.12.) | Bewertung |
| --- | --- | --- | --- |
| Tabellen in `public` | 150 | 150 | gleich |
| Spalten in `public` | 2.312 | 2.315 | 3 neue Spalten in `kontakte` durch Migrationen vom 07.12. |
| Funktionen / Policies / Trigger in `public` | 351 / 1.622 / 625 | 352 / 1.622 / 626 | je 1 Funktion und 1 Trigger aus den Migrationen vom 07.12. |
| Migrationen (Anzahl / höchste Version) | 284 / 20261130184142 | 289 / 20261207182536 | die 5 Migrationen vom 07.12. (KAN-490, KAN-491) fehlen erwartungsgemäß |
| Benutzerkonten (`auth.users`) | 15 | 14 | 1 Konto seit der Sicherung gelöscht; alle 14 heutigen Konten bestanden schon vor der Sicherung |
| Konten mit Passwort-Hash | 14 | – | vorhanden |
| 2FA-Faktoren (davon bestätigt) | 6 (6) | 6 | gleich |
| Verschlüsselte Werte im Format v2 (`tenant_einstellungen`) | 2 | 2 | gleich |
| Dateien im Speicher (nur Metadaten) | 8 | 8 | gleich – die Dateien selbst sind nicht enthalten |
| FK-Waisen gesamt | 0 | 0 | gleich und 0 |
| Datensätze in `public` (Summe) | 35.253 | 35.435 | 137 von 150 Tabellen mit gleicher Anzahl; die Differenz von 182 ist unten vollständig erklärt |

### Tabellen mit abweichender Anzahl

Alle Abweichungen (13 Tabellen in `public` und `auth.users`) liegen in Tabellen, in denen seit der Sicherung gearbeitet wurde. Wo die Tabelle einen Anlagezeitpunkt hat, wurde in der Produktion zusätzlich gezählt, wie viele Zeilen es zum Zeitpunkt der Sicherung schon gab.

| Tabelle | Wiederhergestellt | Produktion | In der Produktion bis zur Sicherung angelegt | Erklärung |
| --- | --- | --- | --- | --- |
| `kontakte` | 8.319 | 8.322 | 8.319 | 3 neu seit der Sicherung |
| `firmen` | 4.668 | 4.671 | 4.668 | 3 neu |
| `ea_transaktionen` | 114 | 115 | 114 | 1 neu |
| `aktivitaeten` | 1.687 | 1.804 | 1.675 | 129 neu, 12 seit der Sicherung entfernt |
| `morgenberichte` | 247 | 271 | – | täglicher Lauf |
| `system_ereignisse` | 304 | 320 | – | laufendes Protokoll |
| `bestandsprotokoll` | 16 | 21 | – | laufendes Protokoll |
| `assistent_unterhaltungen` / `_nachrichten` / `_aktionen` | 9 / 222 / 10 | 12 / 234 / 11 | – | Nutzung des Assistenten |
| `profiles` | 15 | 14 | – | das gelöschte Benutzerkonto |
| `tenant_memberships` | 22 | 21 | – | das gelöschte Benutzerkonto |
| `release_notes_gesehen` | 23 | 22 | – | das gelöschte Benutzerkonto |
| `auth.users` | 15 | 14 | 14 | siehe oben |

Die 12 entfernten Aktivitäten und das gelöschte Benutzerkonto sind Änderungen der Produktion nach der Sicherung, kein Verlust bei der Wiederherstellung – die wiederhergestellte Datenbank enthält sie noch.

## Stichprobe

Statt einzelne Datensätze anzusehen, wurde je Betrieb und Tabelle eine Prüfsumme über **alle** Zeilen gebildet (md5 über jede Zeile, zusammengefasst nach `id`) und zwischen beiden Projekten verglichen. Inhalte wurden dabei nicht eingesehen. 18 Tabellen aus Kellerbuch, Verkauf, E/A, CRM und Weingarten: `weinausbau`, `kellerbuch_buchungen`, `keller_umzuege`, `keller_behandlungen`, `behaelter`, `pressungen`, `fuellungen`, `fuellung_bewegungen`, `rechnungen`, `verkaufsposten`, `zahlungen`, `ea_transaktionen`, `kontakte`, `firmen`, `aktivitaeten`, `grundstuecke`, `weingarten`, `behandlungen`.

| Betrieb | Ergebnis |
| --- | --- |
| Sandbox | 13 von 14 Tabellen mit Daten **bitgleich** (Kellerbuch, Verkauf, Zahlungen, E/A, Firmen, Aktivitäten, Weingarten, Grundstücke). Abweichend nur `kontakte` (1 Zeile, gleiche Anzahl) – die Tabelle hat seit dem 07.12. drei Spalten mehr. |
| Weingut Johannes Gebeshuber (Pilot) | `weinausbau`, `behaelter`, `weingarten`, `grundstuecke`, `behandlungen` **bitgleich**. Abweichend `kontakte`, `firmen`, `aktivitaeten` – dort wurde seit der Sicherung gearbeitet (20 Kontakte und 13 Firmen geändert, 129 Aktivitäten neu) und die Datenkorrektur KAN-490 vom 07.12. eingespielt. |
| Spaetrot Gebeshuber GmbH | `weinausbau` **bitgleich** (einzige der 18 Tabellen mit Daten). |
| Weingut Musterhof (Demo) | Anzahl in 17 von 18 Tabellen gleich (`ea_transaktionen` 103 statt 104), Prüfsummen nur bei `behandlungen` gleich. Der Demo-Betrieb wird jede Nacht um 04:00 neu aufgebaut (letzte Änderung in der Produktion 10.12., 04:00; im Testprojekt 02.12., 04:00) – ein Vergleich der Inhalte ist hier nicht aussagekräftig. |

Der Stand des Demo-Betriebs (letzter nächtlicher Aufbau am 02.12., keiner am 03.12.) und die jüngste Aktivität im Testprojekt (02.12., 06:01) passen zum angegebenen Zeitpunkt der Sicherung.

## Dateispeicher

Die Sicherung der Datenbank enthält **keine Dateien** aus dem Speicher (Anlage 3, 6.1) – nur die Verweise (8 Zeilen in `storage.objects`). Im wiederhergestellten Projekt wären Logos und Dokumente also nicht abrufbar. Der Befund aus der Vorbereitung gilt weiter: vor der Freischaltung des Beleg-Uploads für Kunden braucht es eine eigene Dateisicherung.

## Abweichungen und Hinweise

- Keine Abweichung, die auf einen Fehler der Wiederherstellung hindeutet.
- Im Dashboard steht die jüngste Sicherung oben, die älteste unten – im Runbook ergänzt.
- Nicht geprüft: Anmeldung an einer App gegen das Testprojekt, Dateispeicher, Einstellungen in Vercel/Supabase (Auth, Umgebungsvariablen). Das neue Projekt hat eigene API-Schlüssel; die App müsste im Notfall darauf umgestellt werden.

## Aufräumen

Das Testprojekt `software112-restoretest-2026-12` kostet anteilig wie ein Pro-Projekt und enthält eine vollständige Kopie der Produktionsdaten. Löschen noch am Testtag: Supabase-Dashboard → Projekt → Settings → General → Delete project (Jörgen).

## Nächste Wiederholung

Jährlich im November – nächster Test **November 2027** (Entscheidung Jörgen, 10.12.2026).
