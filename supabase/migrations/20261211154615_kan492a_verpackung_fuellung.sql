-- KAN-492 (11.12.2026): ARA – Verpackung der Flasche je Packstoff an der Füllung. Grundlage für die exportierten
-- Verpackungsmengen (kg Glas, Verschluss, Etikett; Karton kommt aus den Betriebseinstellungen, Migration kan492b).
-- Antworten Hannes 11.12.2026 (Ticket): Packstoffe Glas, Karton, Verschluss, Etikett; ein Verfahren für Betriebe mit
-- eigener ARA-Lizenz und für Betriebe, deren Lieferant lizenziert. Plan von Jörgen am 11.12.2026 freigegeben.
--
--  1. fuellungen.glas_g, verschluss_material (kork | aluminium | kunststoff | glas), verschluss_g, etikett_g – alle
--     optional; Material und Gewicht des Verschlusses nur gemeinsam; die Summe höchstens das Leergewicht (KAN-414),
--     wenn eines erfasst ist. Das Leergewicht bleibt die Grundlage des Bruttogewichts.
--  2. a_freeze auf fuellungen: Positivliste um die vier Spalten erweitert (sonst nach dem Speichern gesperrt, KAN-101).
--  3. s112_fuellung_aendern und s112_fuellung_grund_pflicht (KAN-378): die vier Spalten wie das Leergewicht – nur
--     über die RPC mit Grund; Funktionen sonst wortgleich zur KAN-414-Migration.
--  4. Bestandsprotokoll (z_protokoll_aendern) überwacht die vier Spalten – dort steht der Grund der Änderung.
-- Staging zuerst (sjpeghrlhsowmquacjhb), dann Produktion. Erst danach die App (PR KAN-492 Teil 1) mergen.

-- 1. Spalten ─────────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.fuellungen
  ADD COLUMN glas_g numeric
    CONSTRAINT fuellungen_glas_chk CHECK (glas_g IS NULL OR (glas_g > 0 AND glas_g <= 5000)),
  ADD COLUMN verschluss_material text
    CONSTRAINT fuellungen_verschluss_material_chk CHECK (verschluss_material IS NULL OR verschluss_material IN ('kork', 'aluminium', 'kunststoff', 'glas')),
  ADD COLUMN verschluss_g numeric
    CONSTRAINT fuellungen_verschluss_chk CHECK (verschluss_g IS NULL OR (verschluss_g > 0 AND verschluss_g <= 500)),
  ADD COLUMN etikett_g numeric
    CONSTRAINT fuellungen_etikett_chk CHECK (etikett_g IS NULL OR (etikett_g > 0 AND etikett_g <= 500)),
  ADD CONSTRAINT fuellungen_verschluss_paar_chk CHECK ((verschluss_material IS NULL) = (verschluss_g IS NULL)),
  ADD CONSTRAINT fuellungen_verpackung_summe_chk
    CHECK (leergewicht_g IS NULL OR coalesce(glas_g, 0) + coalesce(verschluss_g, 0) + coalesce(etikett_g, 0) <= leergewicht_g);
COMMENT ON COLUMN public.fuellungen.glas_g IS
  'KAN-492: Gewicht des Glases der leeren Flasche in Gramm (ohne Verschluss, Kapsel, Etikett) – ARA-Packstoff Glas; NULL = nicht erfasst';
COMMENT ON COLUMN public.fuellungen.verschluss_material IS
  'KAN-492: Material des Verschlusses (kork, aluminium, kunststoff, glas) – bestimmt den ARA-Packstoff; nur gemeinsam mit verschluss_g';
COMMENT ON COLUMN public.fuellungen.verschluss_g IS 'KAN-492: Gewicht des Verschlusses in Gramm; NULL = nicht erfasst';
COMMENT ON COLUMN public.fuellungen.etikett_g IS
  'KAN-492: Gewicht der Etiketten einer Flasche in Gramm (alle Etiketten zusammen) – ARA-Packstoff Papier; NULL = nicht erfasst';

-- 2. Sperre der Füllung: Positivliste erweitert ─────────────────────────────────────────────────────────────────
DROP TRIGGER a_freeze ON public.fuellungen;
CREATE TRIGGER a_freeze BEFORE UPDATE OR DELETE ON public.fuellungen
  FOR EACH ROW EXECUTE FUNCTION public.s112_freeze('Füllung gespeichert',
    $$o.storniert_am IS NULL$$,
    'name,vk_preis_brutto,einstandspreis,mwst_pct,zolltarifnummer,notizen,aktiv,leergewicht_g,glas_g,verschluss_material,verschluss_g,etikett_g,aktualisiert_am,storniert_am,storniert_von,storniert_von_name,storno_grund',
    'erstellt_am');

-- 3. Ändern nur mit Grund (KAN-378) ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.s112_fuellung_aendern(p_tenant_id uuid, p_id uuid, p_werte jsonb, p_grund text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  c_erlaubt constant text[] := ARRAY['name', 'vk_preis_brutto', 'einstandspreis', 'mwst_pct', 'zolltarifnummer', 'notizen', 'aktiv', 'leergewicht_g', 'glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g'];
  v_grund   text := btrim(coalesce(p_grund, ''));
  v_f       public.fuellungen%ROWTYPE;
  v_fremd   text[];
  v_name    text;
  v_vk      numeric;
  v_ek      numeric;
  v_mwst    numeric;
  v_kn      text;
  v_notizen text;
  v_aktiv   boolean;
  v_lg      numeric;
  v_glas    numeric;
  v_vmat    text;
  v_vg      numeric;
  v_etik    numeric;
BEGIN
  PERFORM public.pruefe_tenant_zugriff(p_tenant_id, ARRAY['system_admin', 'tenant_admin', 'winzer']);
  PERFORM public.s112_pruefe_abo_schreibsperre(p_tenant_id);   -- KAN-5 Nur-Lesen-Modus
  IF NOT public.ist_service_kontext()
     AND NOT public.s112_darf_schreiben(p_tenant_id, 'kellerbuch', 'warenwirtschaft') THEN
    RAISE EXCEPTION 'Keine Schreibberechtigung für Füllungen in diesem Betrieb' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_grund) < 10 THEN
    RAISE EXCEPTION 'Bitte einen Grund für die Änderung angeben (mindestens 10 Zeichen).'
      USING ERRCODE = '22023', HINT = 'grund_fehlt';
  END IF;
  IF char_length(v_grund) > 500 THEN
    RAISE EXCEPTION 'Der Grund der Änderung ist zu lang (höchstens 500 Zeichen).' USING ERRCODE = '22023';
  END IF;
  IF p_werte IS NULL OR jsonb_typeof(p_werte) <> 'object' THEN
    RAISE EXCEPTION 'Keine Änderungen übergeben.' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(k ORDER BY k) INTO v_fremd FROM jsonb_object_keys(p_werte) k WHERE NOT (k = ANY (c_erlaubt));
  IF v_fremd IS NOT NULL THEN
    RAISE EXCEPTION 'Nicht änderbar: % – nach dem Speichern sind nur Produktname, Preise, MwSt., KN-Code, Leergewicht, Verpackungsgewichte, Notizen und aktiv änderbar.',
      array_to_string(v_fremd, ', ') USING ERRCODE = '22023', HINT = 'freeze';
  END IF;

  SELECT * INTO v_f FROM public.fuellungen f WHERE f.id = p_id AND f.tenant_id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Füllung nicht gefunden – bitte die Seite neu laden.' USING ERRCODE = 'P0002';
  END IF;
  IF v_f.storniert_am IS NOT NULL THEN
    RAISE EXCEPTION 'Die Füllung ist storniert und kann nicht mehr geändert werden.' USING ERRCODE = '42501';
  END IF;

  v_name    := CASE WHEN p_werte ? 'name' THEN btrim(coalesce(p_werte ->> 'name', '')) ELSE v_f.name END;
  v_vk      := CASE WHEN p_werte ? 'vk_preis_brutto' THEN (p_werte ->> 'vk_preis_brutto')::numeric ELSE v_f.vk_preis_brutto END;
  v_ek      := CASE WHEN p_werte ? 'einstandspreis' THEN (p_werte ->> 'einstandspreis')::numeric ELSE v_f.einstandspreis END;
  v_mwst    := CASE WHEN p_werte ? 'mwst_pct' THEN (p_werte ->> 'mwst_pct')::numeric ELSE v_f.mwst_pct END;
  v_kn      := CASE WHEN p_werte ? 'zolltarifnummer' THEN nullif(btrim(coalesce(p_werte ->> 'zolltarifnummer', '')), '') ELSE v_f.zolltarifnummer END;
  v_notizen := CASE WHEN p_werte ? 'notizen' THEN nullif(p_werte ->> 'notizen', '') ELSE v_f.notizen END;
  v_aktiv   := CASE WHEN p_werte ? 'aktiv' THEN (p_werte ->> 'aktiv')::boolean ELSE v_f.aktiv END;
  v_lg      := CASE WHEN p_werte ? 'leergewicht_g' THEN nullif(p_werte ->> 'leergewicht_g', '')::numeric ELSE v_f.leergewicht_g END;
  -- KAN-492: Verpackung je Packstoff (ARA) – Glas, Verschluss (Material + Gewicht), Etikett
  v_glas    := CASE WHEN p_werte ? 'glas_g' THEN nullif(p_werte ->> 'glas_g', '')::numeric ELSE v_f.glas_g END;
  v_vmat    := CASE WHEN p_werte ? 'verschluss_material' THEN nullif(btrim(coalesce(p_werte ->> 'verschluss_material', '')), '') ELSE v_f.verschluss_material END;
  v_vg      := CASE WHEN p_werte ? 'verschluss_g' THEN nullif(p_werte ->> 'verschluss_g', '')::numeric ELSE v_f.verschluss_g END;
  v_etik    := CASE WHEN p_werte ? 'etikett_g' THEN nullif(p_werte ->> 'etikett_g', '')::numeric ELSE v_f.etikett_g END;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Bitte einen Produktnamen angeben.' USING ERRCODE = '22023';
  END IF;
  IF v_mwst IS NULL THEN
    RAISE EXCEPTION 'Bitte einen MwSt.-Satz angeben.' USING ERRCODE = '22023';
  END IF;
  IF v_aktiv IS NULL THEN
    RAISE EXCEPTION 'Bitte „aktiv“ mit ja oder nein angeben.' USING ERRCODE = '22023';
  END IF;
  IF (v_vk IS NOT NULL AND v_vk < 0) OR (v_ek IS NOT NULL AND v_ek < 0) THEN
    RAISE EXCEPTION 'Preise dürfen nicht negativ sein.' USING ERRCODE = '22023';
  END IF;
  IF v_lg IS NOT NULL AND (v_lg <= 0 OR v_lg > 5000) THEN
    RAISE EXCEPTION 'Das Leergewicht der Flasche muss zwischen 1 und 5.000 g liegen (oder leer bleiben).' USING ERRCODE = '22023';
  END IF;
  IF v_glas IS NOT NULL AND (v_glas <= 0 OR v_glas > 5000) THEN
    RAISE EXCEPTION 'Das Glasgewicht der Flasche muss zwischen 1 und 5.000 g liegen (oder leer bleiben).' USING ERRCODE = '22023';
  END IF;
  IF v_vmat IS NOT NULL AND v_vmat NOT IN ('kork', 'aluminium', 'kunststoff', 'glas') THEN
    RAISE EXCEPTION 'Bitte ein gültiges Material für den Verschluss wählen.' USING ERRCODE = '22023';
  END IF;
  IF (v_vmat IS NULL) <> (v_vg IS NULL) THEN
    RAISE EXCEPTION 'Beim Verschluss bitte Material und Gewicht gemeinsam angeben (oder beides leer lassen).' USING ERRCODE = '22023';
  END IF;
  IF v_vg IS NOT NULL AND (v_vg <= 0 OR v_vg > 500) THEN
    RAISE EXCEPTION 'Das Gewicht des Verschlusses muss über 0 und höchstens 500 g sein (oder leer bleiben).' USING ERRCODE = '22023';
  END IF;
  IF v_etik IS NOT NULL AND (v_etik <= 0 OR v_etik > 500) THEN
    RAISE EXCEPTION 'Das Gewicht der Etiketten muss über 0 und höchstens 500 g sein (oder leer bleiben).' USING ERRCODE = '22023';
  END IF;
  IF v_lg IS NOT NULL AND coalesce(v_glas, 0) + coalesce(v_vg, 0) + coalesce(v_etik, 0) > v_lg THEN
    RAISE EXCEPTION 'Glas, Verschluss und Etikett wiegen zusammen mehr als das Leergewicht der Flasche (% g).', v_lg
      USING ERRCODE = '22023', HINT = 'verpackung_summe';
  END IF;

  IF v_name IS NOT DISTINCT FROM v_f.name AND v_vk IS NOT DISTINCT FROM v_f.vk_preis_brutto
     AND v_ek IS NOT DISTINCT FROM v_f.einstandspreis AND v_mwst IS NOT DISTINCT FROM v_f.mwst_pct
     AND v_kn IS NOT DISTINCT FROM v_f.zolltarifnummer AND v_notizen IS NOT DISTINCT FROM v_f.notizen
     AND v_aktiv IS NOT DISTINCT FROM v_f.aktiv AND v_lg IS NOT DISTINCT FROM v_f.leergewicht_g
     AND v_glas IS NOT DISTINCT FROM v_f.glas_g AND v_vmat IS NOT DISTINCT FROM v_f.verschluss_material
     AND v_vg IS NOT DISTINCT FROM v_f.verschluss_g AND v_etik IS NOT DISTINCT FROM v_f.etikett_g THEN
    RETURN false;   -- nichts geändert
  END IF;

  PERFORM set_config('s112.aenderung_grund', v_grund, true);
  UPDATE public.fuellungen f
     SET name = v_name, vk_preis_brutto = v_vk, einstandspreis = v_ek, mwst_pct = v_mwst,
         zolltarifnummer = v_kn, notizen = v_notizen, aktiv = v_aktiv, leergewicht_g = v_lg,
         glas_g = v_glas, verschluss_material = v_vmat, verschluss_g = v_vg, etikett_g = v_etik
   WHERE f.id = v_f.id;
  PERFORM set_config('s112.aenderung_grund', '', true);
  RETURN true;
END
$function$;
REVOKE EXECUTE ON FUNCTION public.s112_fuellung_aendern(uuid, uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.s112_fuellung_aendern(uuid, uuid, jsonb, text) TO authenticated;


CREATE OR REPLACE FUNCTION public.s112_fuellung_grund_pflicht()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
  v_rolle   text := coalesce(nullif(current_setting('role', true), 'none'), session_user::text);
  v_frei    text := nullif(current_setting('s112.freeze_frei', true), '');
  v_alt     jsonb;
  v_neu     jsonb;
  v_spalten text[];
BEGIN
  -- Service-Role, Wartung (s112.loeschen_erlaubt), Demo-Reset, SQL-Editor: nicht betroffen
  IF v_rolle NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  -- Stornierte Füllungen schützt s112_storno_schutz; ein Storno trägt seinen Grund in storno_grund
  IF OLD.storniert_am IS NOT NULL OR NEW.storniert_am IS NOT NULL THEN
    RETURN NEW;
  END IF;
  -- Buchungs-RPCs mit Freeze-Freigabe (Bestand, Verkauf, Etikettieren, Sekt-Stufe, Nachtrag, s112_freeze_korrektur)
  IF v_frei IS NOT NULL AND (v_frei = '*' OR v_frei = TG_TABLE_NAME) THEN
    RETURN NEW;
  END IF;
  -- Grund gesetzt (nur SECURITY-DEFINER-RPCs wie s112_fuellung_aendern setzen ihn)
  IF nullif(btrim(coalesce(current_setting('s112.aenderung_grund', true), '')), '') IS NOT NULL THEN
    RETURN NEW;
  END IF;

  v_alt := to_jsonb(OLD);
  v_neu := to_jsonb(NEW);
  SELECT array_agg(k ORDER BY k) INTO v_spalten
    FROM unnest(ARRAY['name', 'vk_preis_brutto', 'einstandspreis', 'mwst_pct', 'zolltarifnummer', 'notizen', 'aktiv', 'leergewicht_g', 'glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g']) k
   WHERE (v_neu -> k) IS DISTINCT FROM (v_alt -> k);
  IF v_spalten IS NULL THEN
    RETURN NEW;   -- nichts davon geändert
  END IF;

  RAISE EXCEPTION 'Änderungen an einer gespeicherten Füllung brauchen einen Grund (mindestens 10 Zeichen) – bitte über „Füllung bearbeiten“ speichern (betrifft: %).',
    array_to_string(v_spalten, ', ')
    USING ERRCODE = '42501', HINT = 'grund_fehlt',
          DETAIL = jsonb_build_object('tabelle', TG_TABLE_NAME, 'spalten', to_jsonb(v_spalten))::text;
END
$function$;
REVOKE EXECUTE ON FUNCTION public.s112_fuellung_grund_pflicht() FROM PUBLIC, anon, authenticated;


DROP TRIGGER a_grund_pflicht ON public.fuellungen;
CREATE TRIGGER a_grund_pflicht
  BEFORE UPDATE OF name, vk_preis_brutto, einstandspreis, mwst_pct, zolltarifnummer, notizen, aktiv, leergewicht_g,
    glas_g, verschluss_material, verschluss_g, etikett_g ON public.fuellungen
  FOR EACH ROW EXECUTE FUNCTION public.s112_fuellung_grund_pflicht();

-- 4. Bestandsprotokoll ──────────────────────────────────────────────────────────────────────────────────────────
DROP TRIGGER z_protokoll_aendern ON public.fuellungen;
CREATE TRIGGER z_protokoll_aendern AFTER UPDATE OF bestand_flaschen, anzahl_flaschen, menge_liter_gefuellt,
    flaschengroesse_ml, aktiv, weinausbau_id, datum, qualitaet, jahrgang, rebsorte, herkunft_code, pruefnummer,
    anbaugebiet, tenant_id, storniert_am, storno_grund, dac_antrag_id, weinart, erzeugnis, zusatzbezeichnung, land_iso,
    bezeichnung, name, notizen, vk_preis_brutto, einstandspreis, mwst_pct, zolltarifnummer, leergewicht_g,
    glas_g, verschluss_material, verschluss_g, etikett_g ON public.fuellungen
  FOR EACH ROW EXECUTE FUNCTION public.bestandsprotokoll_schreiben('bestand_flaschen', 'anzahl_flaschen',
    'menge_liter_gefuellt', 'flaschengroesse_ml', 'aktiv', 'weinausbau_id', 'datum', 'qualitaet', 'jahrgang', 'rebsorte',
    'herkunft_code', 'pruefnummer', 'anbaugebiet', 'tenant_id', 'storniert_am', 'storno_grund', 'dac_antrag_id', 'weinart',
    'erzeugnis', 'zusatzbezeichnung', 'land_iso', 'bezeichnung', 'name', 'notizen', 'vk_preis_brutto', 'einstandspreis',
    'mwst_pct', 'zolltarifnummer', 'leergewicht_g', 'glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g');

-- Selbstprüfung ─────────────────────────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.s112_fuellung_aendern(uuid, uuid, jsonb, text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.s112_fuellung_aendern(uuid, uuid, jsonb, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.s112_fuellung_grund_pflicht()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.s112_fuellung_grund_pflicht()', 'EXECUTE') THEN
    RAISE EXCEPTION 'KAN-492: Rechte der Funktionen stimmen nicht';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.fuellungen'::regclass
        AND tgname IN ('a_freeze', 'a_grund_pflicht', 'z_protokoll_aendern')) <> 3 THEN
    RAISE EXCEPTION 'KAN-492: Trigger auf fuellungen fehlen';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'fuellungen'
        AND column_name IN ('glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g')) <> 4 THEN
    RAISE EXCEPTION 'KAN-492: Spalten an fuellungen fehlen';
  END IF;
END
$$;
