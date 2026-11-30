-- @bereich: Mostgewicht – Brix als dritte gemessene Einheit (KAN-488, Umrechnung nach Weingesetz: °KMW = 0,85 × Brix)
-- @ziel: Eine Brix-Messung füllt °KMW (= 0,85 × Brix, auf 0,01 abgerundet) und °Oe (aus °KMW wie bei jeder °KMW-Messung);
-- @ziel: eine Messung in °KMW oder °Oe lässt die Brix-Spalte leer. Der Wechsel der Einheit, das Löschen und die Kopie der
-- @ziel: Kellerkette (Einheit brix mit °KMW, ohne Brix) bleiben stimmig. Außerhalb 0–70 °Bx lehnt die Datenbank ab. Alle acht
-- @ziel: Tabellen mit Abgleich tragen Spalte, CHECK und Trigger mit vier Spalten; die Einheit brix ist überall erlaubt.
-- @mutation ohne_bereich: CHECK weinausbau_brix_bereich_check fehlt | rot: (brix_ueber_70|brix_negativ|brix_bereich_checks)
-- @mutation ohne_brix_zweig: s112_kmw_aus_brix rechnet mit Faktor 0,8 | rot: (insert_nur_brix|update_nur_brix|app_brix_mit_einheit)
--
-- software:112 – SQL-Testsuite gegen Staging, Datei 99 (Stand 30.11.2026, KAN-488). Alles zurückgerollt.

DO $test$
DECLARE
  c_datei constant text := '99_brix';
  c_aus   constant text := 'SELECT concat_ws(''/'', kmw, oechsle, mostgewicht_einheit, coalesce(brix::text, ''-'')) FROM public.weinausbau WHERE id = %L';
  v_t0    timestamptz;
  v_erg   text[] := '{}';
  v_a     jsonb;
  v_b     uuid;
  v_bw    uuid;
  v_c1    uuid;
  v_c2    uuid;
  v_c3    uuid;
  v_txt   text;
  v_n     integer;
BEGIN
  PERFORM pg_temp.s112_nur_staging();
  v_t0 := clock_timestamp();

  v_a := pg_temp.s112_aufbau();
  v_b := (v_a ->> 'b')::uuid;
  v_bw := (v_a ->> 'b_w')::uuid;

  PERFORM pg_temp.s112_mutiere('ohne_brix_zweig',
    $m$CREATE OR REPLACE FUNCTION public.s112_kmw_aus_brix(p_brix numeric) RETURNS numeric LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
       SET search_path = public AS $f$ SELECT trunc(round(p_brix, 1) * 0.8, 2) $f$$m$);
  PERFORM pg_temp.s112_mutiere('ohne_bereich',
    $m$ALTER TABLE public.weinausbau DROP CONSTRAINT weinausbau_brix_bereich_check$m$);

  -- ── 1. Katalog: Spalte, CHECKs, Trigger, Rechte ─────────────────────────────────────────────────────────────
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND column_name = 'brix' AND data_type = 'numeric' AND numeric_precision = 4 AND numeric_scale = 1
     AND table_name IN ('ernte_parzellen', 'pressung_weingaerten', 'pressungen', 'reifemessungen', 'traubenverkauf', 'weinanalysen', 'weinausbau', 'zukauf_posten');
  v_erg := v_erg || pg_temp.s112_erwarte('brix_spalten', v_n, 8);
  SELECT count(*) INTO v_n FROM pg_constraint c
   WHERE c.connamespace = 'public'::regnamespace AND c.contype = 'c' AND c.conname LIKE '%\_brix\_bereich\_check' AND pg_get_constraintdef(c.oid) LIKE '%<= (70)::numeric%';
  v_erg := v_erg || pg_temp.s112_erwarte('brix_bereich_checks', v_n, 8);
  SELECT count(*) INTO v_n FROM pg_constraint c
   WHERE c.connamespace = 'public'::regnamespace AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%ARRAY[''kmw''::text, ''oechsle''::text, ''brix''::text]%';
  v_erg := v_erg || pg_temp.s112_erwarte('einheit_checks_mit_brix', v_n, 12);
  SELECT count(*) INTO v_n FROM pg_constraint c
   WHERE c.connamespace = 'public'::regnamespace AND c.contype = 'c' AND pg_get_constraintdef(c.oid) LIKE '%ARRAY[''kmw''::text, ''oechsle''::text]%';
  v_erg := v_erg || pg_temp.s112_erwarte('einheit_checks_ohne_brix', v_n, 0);
  SELECT count(*) INTO v_n FROM pg_trigger t JOIN pg_proc f ON f.oid = t.tgfoid
   WHERE f.proname = 's112_mostgewicht_abgleichen' AND NOT t.tgisinternal AND t.tgname = 'b_mostgewicht' AND t.tgnargs = 4
     AND pg_get_triggerdef(t.oid) LIKE '%mostgewicht_einheit, brix ON%';
  v_erg := v_erg || pg_temp.s112_erwarte('trigger_mit_brix', v_n, 8);
  SELECT count(*) INTO v_n FROM pg_trigger t JOIN pg_proc f ON f.oid = t.tgfoid
   WHERE f.proname = 's112_mostgewicht_abgleichen' AND NOT t.tgisinternal AND t.tgnargs <> 4;
  v_erg := v_erg || pg_temp.s112_erwarte('trigger_ohne_brix', v_n, 0);
  v_erg := v_erg || pg_temp.s112_erwarte('anon_darf_nicht',
    has_function_privilege('anon', 'public.s112_kmw_aus_brix(numeric)', 'EXECUTE') OR has_function_privilege('anon', 'public.s112_brix_aus_kmw(numeric)', 'EXECUTE'), false);
  v_erg := v_erg || pg_temp.s112_erwarte('authenticated_darf',   -- der Abgleich läuft mit den Rechten des Schreibenden
    has_function_privilege('authenticated', 'public.s112_kmw_aus_brix(numeric)', 'EXECUTE') AND has_function_privilege('authenticated', 'public.s112_brix_aus_kmw(numeric)', 'EXECUTE'), true);
  -- die Funktionen der ersten Formel (°Oe = 4,25 × Brix) sind entfernt
  SELECT count(*) INTO v_n FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('s112_oechsle_aus_brix', 's112_brix_aus_oechsle');
  v_erg := v_erg || pg_temp.s112_erwarte('alte_formel_entfernt', v_n, 0);

  -- ── 2. Umrechnung ───────────────────────────────────────────────────────────────────────────────────────────
  v_erg := v_erg || pg_temp.s112_erwarte('formel',
    concat_ws('/', public.s112_kmw_aus_brix(20), public.s112_kmw_aus_brix(0.1), public.s112_kmw_aus_brix(20.5), public.s112_kmw_aus_brix(70), public.s112_brix_aus_kmw(17.4), public.s112_kmw_aus_brix(-1), public.s112_kmw_aus_brix(NULL)),
    '17.00/0.08/17.42/59.50/20.5');
  SELECT count(*) INTO v_n FROM generate_series(0, 700) g WHERE public.s112_brix_aus_kmw(public.s112_kmw_aus_brix(g / 10.0)) <> g / 10.0;
  v_erg := v_erg || pg_temp.s112_erwarte('rueckweg_exakt', v_n, 0);
  -- Gleichlauf mit dem Rechenkern der App (md5 wie in scripts/tests/kan488-brix.test.mjs)
  v_erg := v_erg || pg_temp.s112_erwarte('gleichlauf_brix',
    (SELECT md5(string_agg((n / 10.0)::numeric(4,1)::text || ';' || public.s112_kmw_aus_brix(n / 10.0)::numeric(5,2)::text || ';'
                           || public.s112_oechsle_aus_kmw(public.s112_kmw_aus_brix(n / 10.0))::numeric(5,1)::text || E'\n', '' ORDER BY n))
       FROM generate_series(0, 700) n), '172ddc4ca79148913f31a3d063e10a93');
  v_erg := v_erg || pg_temp.s112_erwarte('gleichlauf_kmw',
    (SELECT md5(string_agg((n / 100.0)::numeric(5,2)::text || ';' || public.s112_brix_aus_kmw(n / 100.0)::numeric(4,1)::text || E'\n', '' ORDER BY n))
       FROM generate_series(0, 6000) n), '8b899ab4798218e10865e0ecea1c25df');

  -- ── 3. Abgleich an einer Charge ─────────────────────────────────────────────────────────────────────────────
  PERFORM pg_temp.s112_als_postgres();
  v_c1 := (pg_temp.s112_beispiel('weinausbau', v_b, v_bw, jsonb_build_object('brix', 20)) ->> 'id')::uuid;
  EXECUTE format(c_aus, v_c1) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('insert_nur_brix', v_txt, '17.00/83.5/brix/20.0');
  v_c2 := (pg_temp.s112_beispiel('weinausbau', v_b, v_bw, jsonb_build_object('kmw', 17)) ->> 'id')::uuid;
  EXECUTE format(c_aus, v_c2) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('insert_nur_kmw_ohne_brix', v_txt, '17.00/83.5/kmw/-');
  -- Kopie der Kellerkette: Einheit brix mit °KMW und °Oe, ohne Brix → der Messwert wird aus °KMW zurückgerechnet
  v_c3 := (pg_temp.s112_beispiel('weinausbau', v_b, v_bw, jsonb_build_object('kmw', 17.08, 'oechsle', 84.0, 'mostgewicht_einheit', 'brix')) ->> 'id')::uuid;
  EXECUTE format(c_aus, v_c3) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('kopie_brix_ohne_messwert', v_txt, '17.08/84.0/brix/20.1');

  UPDATE public.weinausbau SET brix = 22 WHERE id = v_c2;
  EXECUTE format(c_aus, v_c2) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('update_nur_brix', v_txt, '18.70/92.6/brix/22.0');
  UPDATE public.weinausbau SET kmw = 18 WHERE id = v_c2;
  EXECUTE format(c_aus, v_c2) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('update_nur_kmw_leert_brix', v_txt, '18.00/88.8/kmw/-');
  UPDATE public.weinausbau SET oechsle = 90 WHERE id = v_c1;
  EXECUTE format(c_aus, v_c1) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('update_nur_oechsle_leert_brix', v_txt, '18.22/90.0/oechsle/-');
  -- so schreibt die App: Messwert und Einheit, die anderen Spalten leer
  UPDATE public.weinausbau SET brix = 19.5, mostgewicht_einheit = 'brix', kmw = NULL, oechsle = NULL WHERE id = v_c1;
  EXECUTE format(c_aus, v_c1) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('app_brix_mit_einheit', v_txt, '16.57/81.3/brix/19.5');
  -- KAN-488 Teil 2: App und RPCs schreiben °KMW, °Oe und die Einheit, die Brix-Spalte nicht – der Messwert 19,5 → 21 °Bx
  -- kommt als neues °KMW und die Brix-Spalte folgt (vorher gewann der alte Brix-Wert und die Änderung ging verloren)
  UPDATE public.weinausbau SET kmw = 17.85, oechsle = 88.0, mostgewicht_einheit = 'brix' WHERE id = v_c1;
  EXECUTE format(c_aus, v_c1) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('app_brix_neuer_wert_ohne_spalte', v_txt, '17.85/88.0/brix/21.0');
  UPDATE public.weinausbau SET kmw = 17.85, oechsle = 88.0, mostgewicht_einheit = 'brix' WHERE id = v_c1;
  EXECUTE format(c_aus, v_c1) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('app_brix_unveraendert', v_txt, '17.85/88.0/brix/21.0');
  UPDATE public.weinausbau SET brix = NULL WHERE id = v_c3;
  EXECUTE format(c_aus, v_c3) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('nur_brix_leer_haelt_kmw', v_txt, '17.08/84.0/kmw/-');
  UPDATE public.weinausbau SET kmw = NULL, oechsle = NULL, brix = NULL WHERE id = v_c1;
  EXECUTE format(c_aus, v_c1) INTO v_txt;
  v_erg := v_erg || pg_temp.s112_erwarte('alles_leer', v_txt, 'kmw/-');

  -- ── 4. Grenzen ──────────────────────────────────────────────────────────────────────────────────────────────
  v_erg := v_erg || pg_temp.s112_erwarte('brix_ueber_70',
    split_part(pg_temp.s112_fehlertext(format('UPDATE public.weinausbau SET brix = 70.1 WHERE id = %L', v_c1)), ':', 1), '23514');
  v_erg := v_erg || pg_temp.s112_erwarte('brix_negativ',
    split_part(pg_temp.s112_fehlertext(format('UPDATE public.weinausbau SET brix = -0.1 WHERE id = %L', v_c1)), ':', 1), '23514');
  v_erg := v_erg || pg_temp.s112_erwarte('brix_70_erlaubt',
    pg_temp.s112_fehlertext(format('UPDATE public.weinausbau SET brix = 70 WHERE id = %L', v_c1)), 'ok');
  v_erg := v_erg || pg_temp.s112_erwarte('einheit_unbekannt',
    split_part(pg_temp.s112_fehlertext(format('UPDATE public.weinausbau SET mostgewicht_einheit = %L WHERE id = %L', 'babo', v_c2)), ':', 1), '23514');
  -- die bevorzugte Einheit des Betriebs kennt Brix
  v_erg := v_erg || pg_temp.s112_erwarte('einstellung_brix',
    pg_temp.s112_fehlertext(format('UPDATE public.tenant_einstellungen SET mostgewicht_einheit = %L WHERE tenant_id = %L', 'brix', v_b)), 'ok');

  -- ── 5. Als Mitarbeiter: der Abgleich läuft mit dessen Rechten ───────────────────────────────────────────────
  PERFORM pg_temp.s112_als(v_bw);
  v_erg := v_erg || pg_temp.s112_erwarte('als_mitarbeiter',
    pg_temp.s112_versuch(format('UPDATE public.weinausbau SET brix = 21, mostgewicht_einheit = %L, kmw = NULL, oechsle = NULL WHERE id = %L', 'brix', v_c2)), 'k1');
  -- (s112_versuch rollt den Versuch zurück – k1 heißt: eine Zeile geändert, der Abgleich lief ohne Rechtefehler)

  PERFORM pg_temp.s112_ende(c_datei, v_erg, v_t0, 30);
END $test$;
