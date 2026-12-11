-- KAN-492 (11.12.2026): ARA – Angaben des Betriebs und Meldevermerk am Exportauftrag.
--
--  1. tenant_einstellungen.ara_lizenz ('eigen' = der Betrieb ist selbst ARA-Lizenznehmer und zieht die exportierte
--     Menge in seiner Meldung ab; 'lieferant' = der Flaschen- bzw. Kartonlieferant hat lizenziert, die exportierte
--     Menge geht an ihn zur Rückverrechnung; NULL = noch nicht angegeben). Beide Fälle brauchen dieselben Daten
--     (Antwort Hannes 11.12.2026) – die Angabe steuert nur Titel und Hinweistext der Liste.
--     karton_6_g / karton_12_g: Gewicht eines leeren 6er- bzw. 12er-Kartons in Gramm (verpackt wird hauptsächlich
--     in 6er-, teils in 12er-Kartons). Andere Kartongrößen bekommen keinen Schätzwert.
--     Keine Geheimnisse: Spaltenrechte zum Lesen wie die übrigen Betriebsangaben (KAN-135); geschrieben wird per
--     Service-Role aus den Betriebseinstellungen.
--  2. exportauftraege.ara_gemeldet_am: Tag, an dem die Verpackungsmengen des Auftrags an ARA bzw. den Lieferanten
--     gemeldet wurden (Entscheidung B im Plan: Rückforderungen laufen kumuliert über Jahre, ohne Vermerk droht eine
--     Doppelmeldung). In der Freeze-Positivliste, weil der Vermerk erst nach „Versendet“ entsteht; im Bestandsprotokoll.
-- Der Tarifkatalog für den Richtwert in Euro folgt mit der Liste (eigene Migration), sobald die Tarifblätter vorliegen.
-- Staging zuerst (sjpeghrlhsowmquacjhb), dann Produktion. Erst danach die App (PR KAN-492 Teil 1) mergen.

-- 1. Betrieb ─────────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.tenant_einstellungen
  ADD COLUMN ara_lizenz text
    CONSTRAINT tenant_einstellungen_ara_lizenz_chk CHECK (ara_lizenz IS NULL OR ara_lizenz IN ('eigen', 'lieferant')),
  ADD COLUMN karton_6_g numeric
    CONSTRAINT tenant_einstellungen_karton_6_chk CHECK (karton_6_g IS NULL OR (karton_6_g > 0 AND karton_6_g <= 5000)),
  ADD COLUMN karton_12_g numeric
    CONSTRAINT tenant_einstellungen_karton_12_chk CHECK (karton_12_g IS NULL OR (karton_12_g > 0 AND karton_12_g <= 5000));
COMMENT ON COLUMN public.tenant_einstellungen.ara_lizenz IS
  'KAN-492: Verpackungslizenz – eigen (Betrieb ist ARA-Lizenznehmer) oder lieferant (Lieferant hat lizenziert); NULL = nicht angegeben';
COMMENT ON COLUMN public.tenant_einstellungen.karton_6_g IS 'KAN-492: Gewicht eines leeren 6er-Kartons in Gramm (ARA-Packstoff Karton)';
COMMENT ON COLUMN public.tenant_einstellungen.karton_12_g IS 'KAN-492: Gewicht eines leeren 12er-Kartons in Gramm (ARA-Packstoff Karton)';
GRANT SELECT (ara_lizenz, karton_6_g, karton_12_g) ON public.tenant_einstellungen TO authenticated, anon;

-- 2. Exportauftrag: Meldevermerk ─────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.exportauftraege ADD COLUMN ara_gemeldet_am date;
COMMENT ON COLUMN public.exportauftraege.ara_gemeldet_am IS
  'KAN-492: Tag, an dem die exportierten Verpackungsmengen des Auftrags an ARA bzw. den Lieferanten gemeldet wurden; NULL = noch nicht gemeldet';

-- Positivliste der Sperre (KAN-429/KAN-440): wortgleich zum Stand auf der Datenbank, ergänzt um ara_gemeldet_am
DO $kan492$
DECLARE
  c_alt constant text := 'status,emcs_arc_nummer,emcs_status,emcs_datum,verpackung_kg,aktiv,storniert_am,storniert_von,storniert_von_name,storno_grund,verkaufsposten_id,muster_ausgebucht_am,ausfuhr_mrn,ausfuhr_anmeldung_datum,laender_belege,verbrauchsteuer_verfahren,mvv_code,begleitdokument_nr,empfaenger_verbrauchsteuernr';
  v_def text;
BEGIN
  SELECT pg_get_triggerdef(t.oid) INTO v_def FROM pg_trigger t
   WHERE t.tgrelid = 'public.exportauftraege'::regclass AND t.tgname = 'a_freeze';
  IF v_def IS NULL OR position('''' || c_alt || '''' IN v_def) = 0 THEN
    RAISE EXCEPTION 'KAN-492: a_freeze auf exportauftraege hat nicht die erwartete Positivliste – Migration anpassen';
  END IF;
  EXECUTE 'DROP TRIGGER a_freeze ON public.exportauftraege';
  EXECUTE replace(v_def, '''' || c_alt || '''', '''' || c_alt || ',ara_gemeldet_am''');
END
$kan492$;

DROP TRIGGER z_protokoll_aendern ON public.exportauftraege;
CREATE TRIGGER z_protokoll_aendern AFTER UPDATE OF status, emcs_arc_nummer, emcs_status, emcs_datum, datum, lieferdatum,
    kontakt_id, firma_id, destination_land, aktiv, tenant_id, storniert_am, storno_grund, notizen, ara_gemeldet_am ON public.exportauftraege
  FOR EACH ROW EXECUTE FUNCTION public.bestandsprotokoll_schreiben('status', 'emcs_arc_nummer', 'emcs_status', 'emcs_datum',
    'datum', 'lieferdatum', 'kontakt_id', 'firma_id', 'destination_land', 'aktiv', 'tenant_id', 'storniert_am', 'storno_grund',
    'notizen', 'ara_gemeldet_am');

-- Selbstprüfung ─────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.tenant_einstellungen', 'ara_lizenz', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.tenant_einstellungen', 'karton_6_g', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.tenant_einstellungen', 'karton_12_g', 'SELECT') THEN
    RAISE EXCEPTION 'KAN-492: Leserechte der neuen Betriebsangaben fehlen';
  END IF;
  IF NOT (SELECT pg_get_triggerdef(t.oid) LIKE '%empfaenger_verbrauchsteuernr,ara_gemeldet_am''%' FROM pg_trigger t
           WHERE t.tgrelid = 'public.exportauftraege'::regclass AND t.tgname = 'a_freeze') THEN
    RAISE EXCEPTION 'KAN-492: Positivliste von a_freeze auf exportauftraege ohne ara_gemeldet_am';
  END IF;
END
$$;
