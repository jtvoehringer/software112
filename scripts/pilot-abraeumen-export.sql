-- pilot-abraeumen-export.sql – Sicherung der Daten, die scripts/pilot-abraeumen.sql löscht (KAN-185). NUR LESEND.
-- Betriebe: „Weingut Johannes Gebeshuber“ 097f67ed-381e-4bb3-952e-758aa9d3a501, „Spaetrot Gebeshuber GmbH“
-- 0569d025-576d-4d47-a102-17173835dc5d. Als postgres ausführen (SQL-Editor), sonst blendet RLS Zeilen aus.
-- Unmittelbar vor dem echten Lauf (Mitte Dezember) ausführen – Tabellenliste = Abschnitt „abräumen“ in pilot-abraeumen.sql
-- (kommt dort eine Tabelle dazu, hier ebenfalls ergänzen).
--
-- WEGE ZUM EXPORT
--   A) Alles in EINER Datei (empfohlen): im Supabase SQL-Editor nur die Abfrage „TEIL A“ markieren und ausführen →
--      Ergebnis → „Export“ → CSV. Je gelöschter Zeile eine Zeile: tabelle, tenant_id, zeile (komplette Zeile als JSON).
--      Der SQL-Editor zeigt/exportiert bei großen Ergebnissen ggf. nicht alles – Zeilenzahl mit der Summe aus
--      „TEIL A – Kontrolle“ vergleichen; reicht es nicht, Weg C verwenden.
--   B) Je Tabelle eine CSV: in „TEIL B“ die gewünschte Abfrage markieren, ausführen, „Export“ → CSV.
--   C) psql (Verbindungs-URI aus Dashboard → Connect → Session pooler; Passwort nicht in Dateien ablegen), z. B.:
--        \copy (SELECT * FROM public.weinausbau WHERE tenant_id IN (…)) TO 'weinausbau.csv' WITH (FORMAT csv, HEADER)
--      bzw. für TEIL A: \copy (<Abfrage TEIL A ohne Semikolon>) TO 'pilot-export.csv' WITH (FORMAT csv, HEADER)
--      (\copy schreibt auf den eigenen Rechner; COPY … TO STDOUT funktioniert genauso über psql -c).
--   Zusätzlich: Dashboard → Database → Backups – Datum des letzten Backups bzw. PITR-Zeitpunkt notieren.
--   Storage-Dateien (Belege, Dokumente zu Aktivitäten) löscht pilot-abraeumen.sql nicht; sie brauchen keinen Export.
--   CRM (seit 08.12.2026 ebenfalls abgeräumt): eigener „TEIL A-CRM“ – Kontakte, Firmen und der E-Mail-Verlauf sind
--   deutlich größer als die Bewegungsdaten (E-Mail-Texte); zeigt der SQL-Editor nicht alles, Weg C verwenden.

-- ── TEIL A: alles in einer Abfrage ──────────────────────────────────────────────────────────────
SELECT 'weinausbau' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.weinausbau x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'weinausbau_weingaerten' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.weinausbau_weingaerten x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'keller_umzuege' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.keller_umzuege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verschneidungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.verschneidungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'keller_behandlungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.keller_behandlungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'weinanalysen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.weinanalysen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pressungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.pressungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'lesen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.lesen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'weinjahrgaenge' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.weinjahrgaenge x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'traubenverkauf' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.traubenverkauf x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'zukauf_posten' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.zukauf_posten x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'fuellungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.fuellungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'fuellung_chargen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.fuellung_chargen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'fuellung_bewegungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.fuellung_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'dac_antrag' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.dac_antrag x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pruefnummernantraege' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.pruefnummernantraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ama_erntemeldungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.ama_erntemeldungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verkaufsposten' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.verkaufsposten x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verkauf_positionen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.verkauf_positionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'zahlungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.zahlungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'bestellungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.bestellungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'sumup_checkouts' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.sumup_checkouts x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'sumup_transaktionen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.sumup_transaktionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'transportbescheinigungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.transportbescheinigungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'exportauftraege' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.exportauftraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_transaktionen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.ea_transaktionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_belege' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.ea_belege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_monatsabschluss' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.ea_monatsabschluss x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_uva' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.ea_uva x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_dauerauftrag_log' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.ea_dauerauftrag_log x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_dauerauftraege' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.ea_dauerauftraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'konto_umbuchungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.konto_umbuchungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kosteneintraege' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.kosteneintraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'behandlungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.behandlungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'psm_lager_bewegungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.psm_lager_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'duengemittel_lager_bewegungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.duengemittel_lager_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'betriebsmittel_lager_bewegungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.betriebsmittel_lager_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'transaktionszaehler' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.transaktionszaehler x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
-- Nachtrag 14.11.2026: Journal, Abschlüsse und die seit Oktober 2026 neuen Tabellen
UNION ALL SELECT 'kellerbuch_buchungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.kellerbuch_buchungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kellerbuch_abschluesse' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.kellerbuch_abschluesse x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'rechnungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.rechnungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'sonstige_artikel_bewegungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.sonstige_artikel_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'auftraege' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.auftraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'auftrag_positionen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.auftrag_positionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'auftrag_lieferungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.auftrag_lieferungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'export_nachweise' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.export_nachweise x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verkauf_ki_begriffe' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.verkauf_ki_begriffe x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'elabels' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.elabels x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'elabel_umleitungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.elabel_umleitungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'fuellung_etikettierungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.fuellung_etikettierungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'shop_zuordnungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.shop_zuordnungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'shop_warteschlange' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.shop_warteschlange x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'lohnversektungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.lohnversektungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'produktionen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.produktionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'produktion_eingaenge' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.produktion_eingaenge x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kellermittel_buchungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.kellermittel_buchungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'keller_verarbeitungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.keller_verarbeitungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'keller_zugangskorrekturen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.keller_zugangskorrekturen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'charge_umstufungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.charge_umstufungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pruefnummer_chargen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.pruefnummer_chargen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pruefnummer_ereignisse' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.pruefnummer_ereignisse x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'psm_uebermittlungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.psm_uebermittlungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'reifemessungen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.reifemessungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ernte_gst_abgeschlossen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.ernte_gst_abgeschlossen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verschneidung_quellen', p.tenant_id, to_jsonb(k) FROM public.verschneidung_quellen k JOIN public.verschneidungen p ON p.id = k.verschneidung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pressung_behaelter', p.tenant_id, to_jsonb(k) FROM public.pressung_behaelter k JOIN public.pressungen p ON p.id = k.pressung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pressung_weingaerten', p.tenant_id, to_jsonb(k) FROM public.pressung_weingaerten k JOIN public.pressungen p ON p.id = k.pressung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ernte_parzellen', p.tenant_id, to_jsonb(k) FROM public.ernte_parzellen k JOIN public.weinjahrgaenge p ON p.id = k.jahrgang_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ama_meldepositionen', p.tenant_id, to_jsonb(k) FROM public.ama_meldepositionen k JOIN public.ama_erntemeldungen p ON p.id = k.meldung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'bestellung_positionen', p.tenant_id, to_jsonb(k) FROM public.bestellung_positionen k JOIN public.bestellungen p ON p.id = k.bestellung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'exportauftrag_positionen', p.tenant_id, to_jsonb(k) FROM public.exportauftrag_positionen k JOIN public.exportauftraege p ON p.id = k.exportauftrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'export_dokumente', p.tenant_id, to_jsonb(k) FROM public.export_dokumente k JOIN public.exportauftraege p ON p.id = k.exportauftrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kosteneintrag_behaelter', p.tenant_id, to_jsonb(k) FROM public.kosteneintrag_behaelter k JOIN public.kosteneintraege p ON p.id = k.kosteneintrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kosteneintrag_weingaerten', p.tenant_id, to_jsonb(k) FROM public.kosteneintrag_weingaerten k JOIN public.kosteneintraege p ON p.id = k.kosteneintrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'behandlung_grundstuecke', p.tenant_id, to_jsonb(k) FROM public.behandlung_grundstuecke k JOIN public.behandlungen p ON p.id = k.behandlung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'tenant_einstellungen (Nummernkreise)', e.tenant_id, jsonb_build_object('rechnung_zaehler', e.rechnung_zaehler, 'rechnung_zaehler_jahr', e.rechnung_zaehler_jahr, 'charge_zaehler', e.charge_zaehler, 'liefernummer_zaehler', e.liefernummer_zaehler, 'export_zaehler', e.export_zaehler, 'weinausbau_zaehler', e.weinausbau_zaehler, 'angebot_zaehler', e.angebot_zaehler, 'auftrag_zaehler', e.auftrag_zaehler, 'lieferschein_zaehler', e.lieferschein_zaehler, 'gutschrift_zaehler', e.gutschrift_zaehler, 'storno_zaehler', e.storno_zaehler, 'account_zaehler', e.account_zaehler, 'bmd_debitor_zaehler', e.bmd_debitor_zaehler, 'bmd_kreditor_zaehler', e.bmd_kreditor_zaehler) FROM public.tenant_einstellungen e WHERE e.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
ORDER BY 1, 2;

-- TEIL A – Kontrolle: Zeilen je Tabelle
SELECT tabelle, count(*) FROM (
SELECT 'weinausbau' AS tabelle FROM public.weinausbau x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'weinausbau_weingaerten' AS tabelle FROM public.weinausbau_weingaerten x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'keller_umzuege' AS tabelle FROM public.keller_umzuege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verschneidungen' AS tabelle FROM public.verschneidungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'keller_behandlungen' AS tabelle FROM public.keller_behandlungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'weinanalysen' AS tabelle FROM public.weinanalysen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pressungen' AS tabelle FROM public.pressungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'lesen' AS tabelle FROM public.lesen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'weinjahrgaenge' AS tabelle FROM public.weinjahrgaenge x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'traubenverkauf' AS tabelle FROM public.traubenverkauf x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'zukauf_posten' AS tabelle FROM public.zukauf_posten x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'fuellungen' AS tabelle FROM public.fuellungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'fuellung_chargen' AS tabelle FROM public.fuellung_chargen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'fuellung_bewegungen' AS tabelle FROM public.fuellung_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'dac_antrag' AS tabelle FROM public.dac_antrag x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pruefnummernantraege' AS tabelle FROM public.pruefnummernantraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ama_erntemeldungen' AS tabelle FROM public.ama_erntemeldungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verkaufsposten' AS tabelle FROM public.verkaufsposten x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verkauf_positionen' AS tabelle FROM public.verkauf_positionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'zahlungen' AS tabelle FROM public.zahlungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'bestellungen' AS tabelle FROM public.bestellungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'sumup_checkouts' AS tabelle FROM public.sumup_checkouts x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'sumup_transaktionen' AS tabelle FROM public.sumup_transaktionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'transportbescheinigungen' AS tabelle FROM public.transportbescheinigungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'exportauftraege' AS tabelle FROM public.exportauftraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_transaktionen' AS tabelle FROM public.ea_transaktionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_belege' AS tabelle FROM public.ea_belege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_monatsabschluss' AS tabelle FROM public.ea_monatsabschluss x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_uva' AS tabelle FROM public.ea_uva x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_dauerauftrag_log' AS tabelle FROM public.ea_dauerauftrag_log x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ea_dauerauftraege' AS tabelle FROM public.ea_dauerauftraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'konto_umbuchungen' AS tabelle FROM public.konto_umbuchungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kosteneintraege' AS tabelle FROM public.kosteneintraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'behandlungen' AS tabelle FROM public.behandlungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'psm_lager_bewegungen' AS tabelle FROM public.psm_lager_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'duengemittel_lager_bewegungen' AS tabelle FROM public.duengemittel_lager_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'betriebsmittel_lager_bewegungen' AS tabelle FROM public.betriebsmittel_lager_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'transaktionszaehler' AS tabelle FROM public.transaktionszaehler x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kellerbuch_buchungen' AS tabelle FROM public.kellerbuch_buchungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kellerbuch_abschluesse' AS tabelle FROM public.kellerbuch_abschluesse x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'rechnungen' AS tabelle FROM public.rechnungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'sonstige_artikel_bewegungen' AS tabelle FROM public.sonstige_artikel_bewegungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'auftraege' AS tabelle FROM public.auftraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'auftrag_positionen' AS tabelle FROM public.auftrag_positionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'auftrag_lieferungen' AS tabelle FROM public.auftrag_lieferungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'export_nachweise' AS tabelle FROM public.export_nachweise x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verkauf_ki_begriffe' AS tabelle FROM public.verkauf_ki_begriffe x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'elabels' AS tabelle FROM public.elabels x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'elabel_umleitungen' AS tabelle FROM public.elabel_umleitungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'fuellung_etikettierungen' AS tabelle FROM public.fuellung_etikettierungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'shop_zuordnungen' AS tabelle FROM public.shop_zuordnungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'shop_warteschlange' AS tabelle FROM public.shop_warteschlange x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'lohnversektungen' AS tabelle FROM public.lohnversektungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'produktionen' AS tabelle FROM public.produktionen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'produktion_eingaenge' AS tabelle FROM public.produktion_eingaenge x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kellermittel_buchungen' AS tabelle FROM public.kellermittel_buchungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'keller_verarbeitungen' AS tabelle FROM public.keller_verarbeitungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'keller_zugangskorrekturen' AS tabelle FROM public.keller_zugangskorrekturen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'charge_umstufungen' AS tabelle FROM public.charge_umstufungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pruefnummer_chargen' AS tabelle FROM public.pruefnummer_chargen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pruefnummer_ereignisse' AS tabelle FROM public.pruefnummer_ereignisse x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'psm_uebermittlungen' AS tabelle FROM public.psm_uebermittlungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'reifemessungen' AS tabelle FROM public.reifemessungen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ernte_gst_abgeschlossen' AS tabelle FROM public.ernte_gst_abgeschlossen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'verschneidung_quellen' FROM public.verschneidung_quellen k JOIN public.verschneidungen p ON p.id = k.verschneidung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pressung_behaelter' FROM public.pressung_behaelter k JOIN public.pressungen p ON p.id = k.pressung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pressung_weingaerten' FROM public.pressung_weingaerten k JOIN public.pressungen p ON p.id = k.pressung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ernte_parzellen' FROM public.ernte_parzellen k JOIN public.weinjahrgaenge p ON p.id = k.jahrgang_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'ama_meldepositionen' FROM public.ama_meldepositionen k JOIN public.ama_erntemeldungen p ON p.id = k.meldung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'bestellung_positionen' FROM public.bestellung_positionen k JOIN public.bestellungen p ON p.id = k.bestellung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'exportauftrag_positionen' FROM public.exportauftrag_positionen k JOIN public.exportauftraege p ON p.id = k.exportauftrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'export_dokumente' FROM public.export_dokumente k JOIN public.exportauftraege p ON p.id = k.exportauftrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kosteneintrag_behaelter' FROM public.kosteneintrag_behaelter k JOIN public.kosteneintraege p ON p.id = k.kosteneintrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kosteneintrag_weingaerten' FROM public.kosteneintrag_weingaerten k JOIN public.kosteneintraege p ON p.id = k.kosteneintrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'behandlung_grundstuecke' FROM public.behandlung_grundstuecke k JOIN public.behandlungen p ON p.id = k.behandlung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'tenant_einstellungen (Nummernkreise)' FROM public.tenant_einstellungen e WHERE e.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
) s GROUP BY 1 ORDER BY 1;

-- ── TEIL A-CRM (Nachtrag 08.12.2026): Kontakte, Firmen und alles, was an ihnen hängt ─────────────────────────
SELECT 'firmen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.firmen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kontakte' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.kontakte x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'lieferadressen' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.lieferadressen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'datenschutz_consents' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.datenschutz_consents x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'crm_dubletten_ignoriert' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.crm_dubletten_ignoriert x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'aktivitaeten' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.aktivitaeten x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'aktivitaet_dokumente' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.aktivitaet_dokumente x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pipeline_eintraege' AS tabelle, x.tenant_id, to_jsonb(x) AS zeile FROM public.pipeline_eintraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kontakt_firmen', p.tenant_id, to_jsonb(k) FROM public.kontakt_firmen k JOIN public.kontakte p ON p.id = k.kontakt_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kontakt_praeferenzen', p.tenant_id, to_jsonb(k) FROM public.kontakt_praeferenzen k JOIN public.kontakte p ON p.id = k.kontakt_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pipeline_verlauf', p.tenant_id, to_jsonb(k) FROM public.pipeline_verlauf k JOIN public.pipeline_eintraege p ON p.id = k.pipeline_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
ORDER BY 1, 2;

-- TEIL A-CRM – Kontrolle: Zeilen je Tabelle
SELECT tabelle, count(*) FROM (
SELECT 'firmen' AS tabelle FROM public.firmen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kontakte' AS tabelle FROM public.kontakte x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'lieferadressen' AS tabelle FROM public.lieferadressen x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'datenschutz_consents' AS tabelle FROM public.datenschutz_consents x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'crm_dubletten_ignoriert' AS tabelle FROM public.crm_dubletten_ignoriert x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'aktivitaeten' AS tabelle FROM public.aktivitaeten x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'aktivitaet_dokumente' AS tabelle FROM public.aktivitaet_dokumente x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pipeline_eintraege' AS tabelle FROM public.pipeline_eintraege x WHERE x.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kontakt_firmen' FROM public.kontakt_firmen k JOIN public.kontakte p ON p.id = k.kontakt_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'kontakt_praeferenzen' FROM public.kontakt_praeferenzen k JOIN public.kontakte p ON p.id = k.kontakt_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
UNION ALL SELECT 'pipeline_verlauf' FROM public.pipeline_verlauf k JOIN public.pipeline_eintraege p ON p.id = k.pipeline_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d')
) s GROUP BY 1 ORDER BY 1;

-- ── TEIL B: je Tabelle eine Abfrage ──────────────────────────────────────────────────────────────
SELECT * FROM public.weinausbau WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.weinausbau_weingaerten WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.keller_umzuege WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.verschneidungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.keller_behandlungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.weinanalysen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.pressungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.lesen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.weinjahrgaenge WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.traubenverkauf WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.zukauf_posten WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.fuellungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.fuellung_chargen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.fuellung_bewegungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.dac_antrag WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.pruefnummernantraege WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.ama_erntemeldungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.verkaufsposten WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.verkauf_positionen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.zahlungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.bestellungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.sumup_checkouts WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.sumup_transaktionen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.transportbescheinigungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.exportauftraege WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.ea_transaktionen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.ea_belege WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.ea_monatsabschluss WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.ea_uva WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.ea_dauerauftrag_log WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.ea_dauerauftraege WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.konto_umbuchungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.kosteneintraege WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.behandlungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.psm_lager_bewegungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.duengemittel_lager_bewegungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.betriebsmittel_lager_bewegungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.transaktionszaehler WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.kellerbuch_buchungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.kellerbuch_abschluesse WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.rechnungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.sonstige_artikel_bewegungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.auftraege WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.auftrag_positionen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.auftrag_lieferungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.export_nachweise WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.verkauf_ki_begriffe WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.elabels WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.elabel_umleitungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.fuellung_etikettierungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.shop_zuordnungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.shop_warteschlange WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.lohnversektungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.produktionen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.produktion_eingaenge WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.kellermittel_buchungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.keller_verarbeitungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.keller_zugangskorrekturen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.charge_umstufungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.pruefnummer_chargen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.pruefnummer_ereignisse WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.psm_uebermittlungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.reifemessungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.ernte_gst_abgeschlossen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT p.tenant_id AS betrieb, k.* FROM public.verschneidung_quellen k JOIN public.verschneidungen p ON p.id = k.verschneidung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.pressung_behaelter k JOIN public.pressungen p ON p.id = k.pressung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.pressung_weingaerten k JOIN public.pressungen p ON p.id = k.pressung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.ernte_parzellen k JOIN public.weinjahrgaenge p ON p.id = k.jahrgang_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.ama_meldepositionen k JOIN public.ama_erntemeldungen p ON p.id = k.meldung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.bestellung_positionen k JOIN public.bestellungen p ON p.id = k.bestellung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.exportauftrag_positionen k JOIN public.exportauftraege p ON p.id = k.exportauftrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.export_dokumente k JOIN public.exportauftraege p ON p.id = k.exportauftrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.kosteneintrag_behaelter k JOIN public.kosteneintraege p ON p.id = k.kosteneintrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.kosteneintrag_weingaerten k JOIN public.kosteneintraege p ON p.id = k.kosteneintrag_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.behandlung_grundstuecke k JOIN public.behandlungen p ON p.id = k.behandlung_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT tenant_id, rechnung_prefix, rechnung_suffix, rechnung_stellen, rechnung_zaehler, rechnung_zaehler_jahr, charge_prefix, charge_zaehler, liefernummer_prefix, liefernummer_zaehler, export_prefix, export_zaehler, weinausbau_zaehler, angebot_zaehler, auftrag_zaehler, lieferschein_zaehler, gutschrift_zaehler, storno_zaehler, account_zaehler, bmd_debitor_zaehler, bmd_kreditor_zaehler FROM public.tenant_einstellungen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d');
-- CRM (Nachtrag 08.12.2026)
SELECT * FROM public.firmen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.kontakte WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.lieferadressen WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.datenschutz_consents WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.crm_dubletten_ignoriert WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.aktivitaeten WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.aktivitaet_dokumente WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT * FROM public.pipeline_eintraege WHERE tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY tenant_id;
SELECT p.tenant_id AS betrieb, k.* FROM public.kontakt_firmen k JOIN public.kontakte p ON p.id = k.kontakt_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.kontakt_praeferenzen k JOIN public.kontakte p ON p.id = k.kontakt_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
SELECT p.tenant_id AS betrieb, k.* FROM public.pipeline_verlauf k JOIN public.pipeline_eintraege p ON p.id = k.pipeline_id WHERE p.tenant_id IN ('097f67ed-381e-4bb3-952e-758aa9d3a501', '0569d025-576d-4d47-a102-17173835dc5d') ORDER BY 1;
