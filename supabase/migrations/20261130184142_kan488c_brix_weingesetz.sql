-- KAN-488 (30.11.2026): Brix-Umrechnung nach dem Weingesetz – °KMW = 0,85 × Brix (Variante D)
--
-- Entscheidung Jörgen (Ticket-Kommentar und Chat, 30.11.2026, abends): Variante D ersetzt die am Vormittag umgesetzte
-- Formel °Oe = 4,25 × Brix (20261130112006_kan488a_brix, 20261130175305_kan488b_brix_abgleich).
-- Grundlage: Weingesetz 2009 § 2 Abs. 1 Z 7 – 1 °KMW ist 1:17 des Massengehalts einer wässrigen Saccharoselösung von
-- 20 %, also 20 °Bx = 17 °KMW.
-- Rechenregeln:
--   gemessen in Brix (≤ 1 Stelle, 0–70 °Bx): °KMW = 0,85 × Brix, auf 0,01 ABGERUNDET (nie über eine Stufenschwelle),
--   °Oe daraus wie bei jeder °KMW-Messung (s112_oechsle_aus_kmw, BKI-Formel). Die Stufe kommt weiter nur aus °KMW.
--   gemessen in °KMW oder °Oe: die Brix-Spalte bleibt leer; die App zeigt Brix = °KMW ÷ 0,85 als umgerechneten Wert.
--   Ein Brix-Messwert lässt sich aus seinem °KMW exakt zurückrechnen (0,1 °Bx = 0,085 °KMW, das Abrunden nimmt höchstens
--   0,005 °KMW) – App und RPCs schreiben weiter nur °KMW, °Oe und die Einheit, die Brix-Spalte füllt der Trigger.
--   Bereich: 70 °Bx = 59,50 °KMW (°KMW endet bei 60); der CHECK der Brix-Spalte geht deshalb von 80 auf 70.
-- Keine Datenänderung: Es gibt noch keine in Brix gemessene Zeile (die Migration bricht sonst ab, statt Werte nach der
-- alten Formel stehen zu lassen). Trigger, Spalten und die CHECKs auf die Einheit bleiben.

-- ── 0. Schutz: noch keine Brix-Messung im Bestand ────────────────────────────────────────────────────────────────────
DO $kan488$
DECLARE
  t   text;
  v_n bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY['ernte_parzellen', 'pressung_weingaerten', 'pressungen', 'reifemessungen', 'traubenverkauf', 'weinanalysen', 'weinausbau', 'zukauf_posten'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE mostgewicht_einheit = ''brix'' OR brix IS NOT NULL', t) INTO v_n;
    IF v_n > 0 THEN
      RAISE EXCEPTION 'KAN-488: % Zeile(n) mit Brix in %, vor der Umstellung der Formel klären', v_n, t;
    END IF;
  END LOOP;
  SELECT (SELECT count(*) FROM public.keller_umzuege WHERE mostgewicht_einheit_vorher = 'brix' OR mostgewicht_einheit_nachher = 'brix')
       + (SELECT count(*) FROM public.verschneidungen WHERE ziel_mostgewicht_einheit_vorher = 'brix') INTO v_n;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'KAN-488: % Umzug/Verschnitt mit Einheit Brix, vor der Umstellung der Formel klären', v_n;
  END IF;
END
$kan488$;

-- ── 1. Umrechnung ────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE FUNCTION public.s112_kmw_aus_brix(p_brix numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
SET search_path = public
AS $$
  -- °KMW = 0,85 × Brix, Brix zuvor auf 0,1, Ergebnis auf 0,01 abgerundet
  SELECT CASE WHEN p_brix >= 0 AND p_brix < 1000
              THEN trunc(round(p_brix, 1) * 0.85, 2)
         END
$$;

CREATE FUNCTION public.s112_brix_aus_kmw(p_kmw numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
SET search_path = public
AS $$
  -- Brix = °KMW ÷ 0,85, °KMW zuvor auf 0,01, Ergebnis kaufmännisch auf 0,1
  SELECT CASE WHEN p_kmw >= 0 AND p_kmw < 1000
              THEN round(round(p_kmw, 2) / 0.85, 1)
         END
$$;
-- wie s112_oechsle_aus_kmw/s112_kmw_aus_oechsle: der Abgleich-Trigger läuft mit den Rechten des Schreibenden
REVOKE EXECUTE ON FUNCTION public.s112_kmw_aus_brix(numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.s112_brix_aus_kmw(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.s112_kmw_aus_brix(numeric) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.s112_brix_aus_kmw(numeric) TO authenticated, service_role;

-- ── 2. Bereich der Brix-Spalte: 0–70 °Bx ─────────────────────────────────────────────────────────────────────────────
DO $kan488$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ernte_parzellen', 'pressung_weingaerten', 'pressungen', 'reifemessungen', 'traubenverkauf', 'weinanalysen', 'weinausbau', 'zukauf_posten'] LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', t, t || '_brix_bereich_check');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (brix IS NULL OR (mostgewicht_einheit = ''brix'' AND brix >= 0 AND brix <= 70))', t, t || '_brix_bereich_check');
    EXECUTE format('COMMENT ON COLUMN public.%I.brix IS %L', t,
      'KAN-488: Mostgewicht in °Bx, nur wenn in Brix gemessen (mostgewicht_einheit = brix); °KMW = 0,85 × Brix (Weingesetz § 2 Abs. 1 Z 7) und °Oe rechnet s112_mostgewicht_abgleichen.');
  END LOOP;
END
$kan488$;

-- ── 3. Abgleich: Brix → °KMW → °Oe ───────────────────────────────────────────────────────────────────────────────────
-- Vollständige Neufassung. Gegenüber kan488b: eine Brix-Messung rechnet °KMW (× 0,85) und daraus °Oe; ohne Brix-Wert
-- kommt er aus dem °KMW (neue Zeile, gewechselte Einheit, geändertes °KMW); ein gelöschter Brix-Wert lässt °KMW stehen.
CREATE OR REPLACE FUNCTION public.s112_mostgewicht_abgleichen()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_sp_kmw   text  := TG_ARGV[0];
  v_sp_oe    text  := TG_ARGV[1];
  v_sp_einh  text  := TG_ARGV[2];
  v_sp_bx    text  := CASE WHEN TG_NARGS = 4 THEN TG_ARGV[3] END;
  v_neu      jsonb := to_jsonb(NEW);
  v_alt      jsonb;
  v_kmw      numeric;
  v_oe       numeric;
  v_bx       numeric;
  v_einheit  text;
  v_kmw_neu  boolean := false;
  v_oe_neu   boolean := false;
  v_bx_neu   boolean := false;
  v_einh_neu boolean := false;
BEGIN
  IF TG_NARGS NOT IN (3, 4) OR NOT (v_neu ? v_sp_kmw AND v_neu ? v_sp_oe AND v_neu ? v_sp_einh) OR (v_sp_bx IS NOT NULL AND NOT v_neu ? v_sp_bx) THEN
    RAISE EXCEPTION 's112_mostgewicht_abgleichen auf „%“: drei oder vier Spaltennamen erwartet (°KMW, °Oe, Einheit, Brix)', TG_TABLE_NAME
      USING ERRCODE = '39P01';
  END IF;

  v_kmw     := (v_neu ->> v_sp_kmw)::numeric;
  v_oe      := (v_neu ->> v_sp_oe)::numeric;
  v_bx      := CASE WHEN v_sp_bx IS NOT NULL THEN (v_neu ->> v_sp_bx)::numeric END;
  v_einheit := coalesce(v_neu ->> v_sp_einh, 'kmw');
  IF TG_OP = 'UPDATE' THEN
    v_alt      := to_jsonb(OLD);
    v_kmw_neu  := (v_neu -> v_sp_kmw)  IS DISTINCT FROM (v_alt -> v_sp_kmw);
    v_oe_neu   := (v_neu -> v_sp_oe)   IS DISTINCT FROM (v_alt -> v_sp_oe);
    v_einh_neu := (v_neu -> v_sp_einh) IS DISTINCT FROM (v_alt -> v_sp_einh);
    v_bx_neu   := v_sp_bx IS NOT NULL AND (v_neu -> v_sp_bx) IS DISTINCT FROM (v_alt -> v_sp_bx);
  END IF;

  -- 1. gemessene Einheit
  IF TG_OP = 'INSERT' AND v_kmw IS NULL AND v_oe IS NULL AND v_bx IS NOT NULL THEN
    v_einheit := 'brix';                    -- KAN-488: nur Brix mitgegeben
  ELSIF TG_OP = 'INSERT' AND v_kmw IS NULL AND v_oe IS NOT NULL AND v_einheit <> 'brix' THEN
    v_einheit := 'oechsle';
  ELSIF v_einh_neu THEN
    NULL;                                   -- ausdrücklich gewechselte Einheit gilt (neuer Code: alle
                                            -- Spalten; °KMW nach B kann sich bei gleichem °Oe ändern)
  ELSIF v_bx_neu AND v_bx IS NOT NULL AND NOT v_kmw_neu AND NOT v_oe_neu THEN
    v_einheit := 'brix';                    -- KAN-488: nur Brix geändert
  ELSIF v_kmw_neu AND NOT v_oe_neu THEN
    v_einheit := 'kmw';
  ELSIF v_oe_neu AND NOT v_kmw_neu THEN
    v_einheit := 'oechsle';
  END IF;                                   -- sonst: mitgegeben (INSERT: Standard 'kmw')
  IF v_einheit = 'oechsle' AND v_oe IS NULL AND v_kmw IS NOT NULL THEN
    v_einheit := 'kmw';                     -- leeres °Oe löscht nie °KMW
  END IF;
  IF v_einheit = 'kmw' AND v_kmw IS NULL AND v_oe IS NOT NULL AND v_oe_neu THEN
    v_einheit := 'oechsle';                 -- gelöschtes °KMW löscht nie ein neu gemessenes °Oe
  END IF;                                   -- (UPDATE °KMW → NULL, °Oe neu, Einheit nicht/als kmw mitgegeben;
                                            --  INSERT nur °Oe fängt schon der zweite Zweig ab)
  -- KAN-488: Einheit Brix, die Brix-Spalte wurde nicht mitgegeben, aber °KMW ist neu – App und RPCs schreiben nur
  -- °KMW, °Oe und die Einheit (Messwert 20 → 21 °Bx kommt als 17,00 → 17,85 °KMW). Ohne diesen Zweig rechnete
  -- Abschnitt 2 aus dem alten Brix-Wert zurück und die Änderung ginge verloren.
  IF TG_OP = 'UPDATE' AND v_einheit = 'brix' AND v_sp_bx IS NOT NULL AND NOT v_bx_neu AND v_kmw_neu AND v_kmw IS NOT NULL THEN
    v_bx := public.s112_brix_aus_kmw(v_kmw);
  END IF;
  -- KAN-488: Einheit Brix ohne Brix-Wert
  IF v_einheit = 'brix' AND v_bx IS NULL AND v_sp_bx IS NOT NULL THEN
    IF v_kmw IS NOT NULL AND NOT v_bx_neu THEN
      v_bx := public.s112_brix_aus_kmw(v_kmw);      -- Kopie mit Einheit und °KMW (RPCs der Kellerkette): der Messwert
                                                    -- lässt sich aus seinem °KMW exakt zurückrechnen
    ELSIF v_kmw IS NOT NULL THEN
      v_einheit := 'kmw';                   -- gelöschtes Brix löscht nie °KMW
    ELSIF v_oe IS NOT NULL THEN
      v_einheit := 'oechsle';               -- … und nie °Oe
    END IF;
  END IF;

  -- 2. andere Spalten rechnen (Bereich wie die CHECKs; außerhalb bleiben sie leer → CHECK lehnt ab;
  --    350 °Oe = 59,78 °KMW, 60 °KMW = 351,6 °Oe, 70 °Bx = 59,50 °KMW – die gerechnete Spalte bleibt immer im Bereich)
  IF v_einheit = 'brix' AND v_sp_bx IS NOT NULL THEN
    v_bx  := round(v_bx, 1);
    v_kmw := CASE WHEN v_bx BETWEEN 0 AND 70 THEN public.s112_kmw_aus_brix(v_bx) END;
    v_oe  := CASE WHEN v_kmw IS NOT NULL THEN public.s112_oechsle_aus_kmw(v_kmw) END;
  ELSIF v_einheit = 'oechsle' THEN
    v_oe  := round(v_oe, 1);
    v_kmw := CASE WHEN v_oe BETWEEN 0 AND 350 THEN public.s112_kmw_aus_oechsle(v_oe) END;
    v_bx  := NULL;
  ELSIF v_einheit IN ('kmw', 'brix') THEN   -- 'brix' an einer Tabelle ohne Brix-Spalte: °KMW ist der gespeicherte Wert
    v_oe  := CASE WHEN v_kmw BETWEEN 0 AND 60 THEN public.s112_oechsle_aus_kmw(v_kmw) END;
    v_bx  := NULL;                          -- die Brix-Spalte trägt nur Messwerte
  END IF;                                   -- unbekannte Einheit: <tabelle>_mostgewicht_einheit_check lehnt ab

  -- 3. ohne Messwert gilt der Standard
  IF v_kmw IS NULL AND v_oe IS NULL AND v_bx IS NULL AND v_einheit IN ('oechsle', 'brix') THEN
    v_einheit := 'kmw';
  END IF;

  NEW := jsonb_populate_record(NEW, jsonb_build_object(v_sp_kmw, v_kmw, v_sp_oe, v_oe, v_sp_einh, v_einheit)
           || CASE WHEN v_sp_bx IS NOT NULL THEN jsonb_build_object(v_sp_bx, v_bx) ELSE '{}'::jsonb END);
  RETURN NEW;
END
$$;

-- ── 4. Die Funktionen der alten Formel entfallen (nur der Abgleich hat sie verwendet) ────────────────────────────────
DROP FUNCTION public.s112_oechsle_aus_brix(numeric);
DROP FUNCTION public.s112_brix_aus_oechsle(numeric);
