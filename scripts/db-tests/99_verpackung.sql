-- @bereich: Füllung – Verpackung je Packstoff, Betrieb – Kartongewichte und ARA-Lizenz, Exportauftrag – Meldevermerk (KAN-492)
-- @ziel: Glas, Verschluss (Material + Gewicht) und Etikett einer gespeicherten Füllung ändert ein Mitarbeiter nur über
-- @ziel: s112_fuellung_aendern mit Grund; direkt endet es mit 42501. Material und Gewicht des Verschlusses gehören
-- @ziel: zusammen, die Summe übersteigt das Leergewicht nicht. Den Meldevermerk eines versendeten Exportauftrags setzt
-- @ziel: ein Mitarbeiter trotz Sperre; die neuen Betriebsangaben sind lesbar, aber nicht direkt schreibbar.
-- @mutation ohne_grund_trigger: Trigger a_grund_pflicht ohne die vier Verpackungsspalten | rot: direkt_ohne_grund
-- @mutation ohne_summe: CHECK fuellungen_verpackung_summe_chk entfernt | rot: check_summe
-- @mutation ohne_paar: CHECK fuellungen_verschluss_paar_chk entfernt | rot: check_paar
--
-- software:112 – SQL-Testsuite gegen Staging, Datei 99_verpackung (Stand 11.12.2026, KAN-492). Alles zurückgerollt.
-- Personen: Mitarbeiter b_w und Leser b_l in Betrieb B.

DO $test$
DECLARE
  c_datei constant text := '99_verpackung';
  c_rpc   constant text := 'SELECT public.s112_fuellung_aendern(%L, %L, %L::jsonb, %L)';
  v_t0    timestamptz;
  v_erg   text[] := '{}';
  v_a     jsonb;
  v_b     uuid;
  v_bw    uuid;
  v_bl    uuid;
  v_f     uuid;
  v_ex    uuid;
BEGIN
  PERFORM pg_temp.s112_nur_staging();
  v_t0 := clock_timestamp();

  -- ── 0. Aufbau (als postgres) ─────────────────────────────────────────────────────────────────────────────
  v_a := pg_temp.s112_aufbau();
  v_b := (v_a ->> 'b')::uuid;
  v_bw := (v_a ->> 'b_w')::uuid;
  v_bl := (v_a ->> 'b_l')::uuid;
  v_f := (pg_temp.s112_beispiel('fuellungen', v_b, v_bw, '{"bestand_flaschen": "100", "anzahl_flaschen": "100"}') ->> 'id')::uuid;
  UPDATE public.tenant_einstellungen SET modul_export = true WHERE tenant_id = v_b;
  v_ex := (pg_temp.s112_beispiel('exportauftraege', v_b, v_bw) ->> 'id')::uuid;

  PERFORM pg_temp.s112_mutiere('ohne_grund_trigger', $m$
    DROP TRIGGER a_grund_pflicht ON public.fuellungen;
    CREATE TRIGGER a_grund_pflicht BEFORE UPDATE OF name, vk_preis_brutto, einstandspreis, mwst_pct, zolltarifnummer, notizen, aktiv, leergewicht_g
      ON public.fuellungen FOR EACH ROW EXECUTE FUNCTION public.s112_fuellung_grund_pflicht()$m$);
  PERFORM pg_temp.s112_mutiere('ohne_summe', $m$ALTER TABLE public.fuellungen DROP CONSTRAINT fuellungen_verpackung_summe_chk$m$);
  PERFORM pg_temp.s112_mutiere('ohne_paar', $m$ALTER TABLE public.fuellungen DROP CONSTRAINT fuellungen_verschluss_paar_chk$m$);

  -- ── 1. Katalog: Positivliste, Protokoll, Leserechte ──────────────────────────────────────────────────────
  v_erg := v_erg || pg_temp.s112_erwarte('freeze_positivliste',
    (SELECT pg_get_triggerdef(t.oid) LIKE '%leergewicht_g,glas_g,verschluss_material,verschluss_g,etikett_g,aktualisiert_am%' FROM pg_trigger t
      WHERE t.tgrelid = 'public.fuellungen'::regclass AND t.tgname = 'a_freeze'), true);
  v_erg := v_erg || pg_temp.s112_erwarte('protokoll_ueberwacht',
    (SELECT pg_get_triggerdef(t.oid) LIKE '%''glas_g'', ''verschluss_material'', ''verschluss_g'', ''etikett_g'')' FROM pg_trigger t
      WHERE t.tgrelid = 'public.fuellungen'::regclass AND t.tgname = 'z_protokoll_aendern'), true);
  v_erg := v_erg || pg_temp.s112_erwarte('export_freeze_positivliste',
    (SELECT pg_get_triggerdef(t.oid) LIKE '%empfaenger_verbrauchsteuernr,ara_gemeldet_am''%' FROM pg_trigger t
      WHERE t.tgrelid = 'public.exportauftraege'::regclass AND t.tgname = 'a_freeze'), true);
  v_erg := v_erg || pg_temp.s112_erwarte('betrieb_lesbar',
    has_column_privilege('authenticated', 'public.tenant_einstellungen', 'ara_lizenz', 'SELECT')
    AND has_column_privilege('authenticated', 'public.tenant_einstellungen', 'karton_6_g', 'SELECT')
    AND has_column_privilege('authenticated', 'public.tenant_einstellungen', 'karton_12_g', 'SELECT'), true);

  -- ── 2. Mitarbeiter: nur mit Grund über die RPC ───────────────────────────────────────────────────────────
  PERFORM pg_temp.s112_als(v_bw);
  v_erg := v_erg || pg_temp.s112_erwarte('direkt_ohne_grund',
    pg_temp.s112_versuch(format('UPDATE public.fuellungen SET glas_g = 480, etikett_g = 2 WHERE id = %L', v_f)), 'T');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_mit_grund',
    pg_temp.s112_fehlertext(format(c_rpc, v_b, v_f,
      '{"leergewicht_g": 500, "glas_g": 480, "verschluss_material": "kork", "verschluss_g": 5.5, "etikett_g": 2}', 'S112TEST Verpackung nachgetragen')), 'ok');
  v_erg := v_erg || pg_temp.s112_erwarte('werte_gespeichert',
    pg_temp.s112_zaehle(format('SELECT count(*) FROM public.fuellungen WHERE id = %L AND glas_g = 480 AND verschluss_material = %L AND verschluss_g = 5.5 AND etikett_g = 2', v_f, 'kork')), '1');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_unveraendert',
    pg_temp.s112_fehlertext(format(c_rpc, v_b, v_f, '{"glas_g": 480}', 'S112TEST Verpackung ohne Änderung')), 'ok');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_summe_zu_gross',
    pg_temp.s112_versuch(format(c_rpc, v_b, v_f, '{"glas_g": 495}', 'S112TEST Glas schwerer als Flasche')), 'E22023');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_leergewicht_zu_klein',
    pg_temp.s112_versuch(format(c_rpc, v_b, v_f, '{"leergewicht_g": 480}', 'S112TEST Leergewicht unter der Summe')), 'E22023');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_material_ohne_gewicht',
    pg_temp.s112_versuch(format(c_rpc, v_b, v_f, '{"verschluss_g": null}', 'S112TEST Verschluss ohne Gewicht')), 'E22023');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_material_unbekannt',
    pg_temp.s112_versuch(format(c_rpc, v_b, v_f, '{"verschluss_material": "holz"}', 'S112TEST unbekanntes Material')), 'E22023');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_etikett_zu_schwer',
    pg_temp.s112_versuch(format(c_rpc, v_b, v_f, '{"etikett_g": 501}', 'S112TEST Etikett zu schwer')), 'E22023');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_grund_kurz',
    pg_temp.s112_versuch(format(c_rpc, v_b, v_f, '{"glas_g": 470}', 'kurz')), 'E22023');
  v_erg := v_erg || pg_temp.s112_erwarte('rpc_verschluss_leeren',
    pg_temp.s112_versuch(format(c_rpc, v_b, v_f, '{"verschluss_material": null, "verschluss_g": null}', 'S112TEST Verschluss entfernt')), 'k1');
  PERFORM pg_temp.s112_als(v_bl);
  v_erg := v_erg || pg_temp.s112_erwarte('leser_abgelehnt',
    pg_temp.s112_versuch(format(c_rpc, v_b, v_f, '{"glas_g": 470}', 'S112TEST Leser ändert Glasgewicht')), 'T');

  -- ── 3. Bestandsprotokoll trägt den Grund ─────────────────────────────────────────────────────────────────
  PERFORM pg_temp.s112_als_postgres();
  v_erg := v_erg || pg_temp.s112_erwarte('grund_im_protokoll',
    (SELECT count(*) FROM public.bestandsprotokoll p
      WHERE p.tenant_id = v_b AND p.tabelle = 'fuellungen' AND p.datensatz_id::text = v_f::text AND p.grund = 'S112TEST Verpackung nachgetragen'), 1::bigint);

  -- ── 4. CHECKs (als postgres: ohne Trigger-Pflichten der API-Rollen) ──────────────────────────────────────
  v_erg := v_erg || pg_temp.s112_erwarte('check_summe',
    pg_temp.s112_versuch(format('UPDATE public.fuellungen SET glas_g = 499, etikett_g = 2 WHERE id = %L', v_f)), 'E23514');
  v_erg := v_erg || pg_temp.s112_erwarte('check_paar',
    pg_temp.s112_versuch(format('UPDATE public.fuellungen SET verschluss_material = %L, verschluss_g = NULL WHERE id = %L', 'kork', v_f)), 'E23514');
  v_erg := v_erg || pg_temp.s112_erwarte('check_material',
    pg_temp.s112_versuch(format('UPDATE public.fuellungen SET verschluss_material = %L, verschluss_g = 5 WHERE id = %L', 'holz', v_f)), 'E23514');
  v_erg := v_erg || pg_temp.s112_erwarte('check_glas_null',
    pg_temp.s112_versuch(format('UPDATE public.fuellungen SET glas_g = 0 WHERE id = %L', v_f)), 'E23514');
  v_erg := v_erg || pg_temp.s112_erwarte('check_karton',
    pg_temp.s112_versuch(format('UPDATE public.tenant_einstellungen SET karton_6_g = 0 WHERE tenant_id = %L', v_b)), 'E23514');
  v_erg := v_erg || pg_temp.s112_erwarte('check_lizenz',
    pg_temp.s112_versuch(format('UPDATE public.tenant_einstellungen SET ara_lizenz = %L WHERE tenant_id = %L', 'keine', v_b)), 'E23514');
  UPDATE public.tenant_einstellungen SET ara_lizenz = 'lieferant', karton_6_g = 300, karton_12_g = 520 WHERE tenant_id = v_b;

  -- ── 5. Betriebsangaben: Mitarbeiter liest, schreibt aber nicht direkt (a_schutz_plattformfelder) ─────────
  PERFORM pg_temp.s112_als(v_bw);
  v_erg := v_erg || pg_temp.s112_erwarte('betrieb_lesen',
    pg_temp.s112_zaehle(format('SELECT count(*) FROM public.tenant_einstellungen WHERE tenant_id = %L AND ara_lizenz = %L AND karton_6_g = 300', v_b, 'lieferant')), '1');
  v_erg := v_erg || pg_temp.s112_erwarte('betrieb_direkt_gesperrt',
    left(pg_temp.s112_versuch(format('UPDATE public.tenant_einstellungen SET karton_6_g = 310 WHERE tenant_id = %L', v_b)), 1) <> 'k', true);

  -- ── 6. Meldevermerk am Exportauftrag: auch nach „Versendet“ setzbar, steht im Protokoll ──────────────────
  PERFORM pg_temp.s112_als_postgres();
  UPDATE public.exportauftraege SET status = 'versendet' WHERE id = v_ex;
  PERFORM pg_temp.s112_als(v_bw);
  v_erg := v_erg || pg_temp.s112_erwarte('gemeldet_setzen',
    pg_temp.s112_fehlertext(format('UPDATE public.exportauftraege SET ara_gemeldet_am = %L WHERE id = %L', pg_temp.s112_heute(), v_ex)), 'ok');
  v_erg := v_erg || pg_temp.s112_erwarte('gemeldet_gespeichert',
    pg_temp.s112_zaehle(format('SELECT count(*) FROM public.exportauftraege WHERE id = %L AND ara_gemeldet_am = %L', v_ex, pg_temp.s112_heute())), '1');
  v_erg := v_erg || pg_temp.s112_erwarte('versendet_sonst_gesperrt',
    left(pg_temp.s112_versuch(format('UPDATE public.exportauftraege SET notizen = %L WHERE id = %L', 'S112TEST', v_ex)), 1) <> 'k', true);
  v_erg := v_erg || pg_temp.s112_erwarte('gemeldet_zuruecknehmen',
    pg_temp.s112_versuch(format('UPDATE public.exportauftraege SET ara_gemeldet_am = NULL WHERE id = %L', v_ex)), 'k1');
  PERFORM pg_temp.s112_als(v_bl);
  v_erg := v_erg || pg_temp.s112_erwarte('gemeldet_leser',
    left(pg_temp.s112_versuch(format('UPDATE public.exportauftraege SET ara_gemeldet_am = %L WHERE id = %L', pg_temp.s112_heute(), v_ex)), 2) <> 'k1', true);
  PERFORM pg_temp.s112_als_postgres();
  v_erg := v_erg || pg_temp.s112_erwarte('gemeldet_im_protokoll',
    (SELECT count(*) FROM public.bestandsprotokoll p
      WHERE p.tenant_id = v_b AND p.tabelle = 'exportauftraege' AND p.datensatz_id::text = v_ex::text
        AND 'ara_gemeldet_am' = ANY (p.geaenderte_spalten)), 1::bigint);

  PERFORM pg_temp.s112_ende(c_datei, v_erg, v_t0, 28);
END
$test$;
