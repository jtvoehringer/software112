-- KAN-488 Teil 1 (30.11.2026): Brix als dritte gemessene Einheit des Mostgewichts.
--
-- Entscheidungen Jörgen (Ticket und Chat, 30.11.2026):
--   1  °Oe = 4,25 × Brix (Quelle im Ticket); °KMW ↔ °Oe bleibt die BKI-Formel
--   2A der Brix-Messwert bleibt in einer eigenen Spalte erhalten, °Oe und °KMW werden abgeleitet
-- Rechenregeln:
--   gemessen in Brix (≤ 1 Stelle, 0–80 °Bx): °Oe = 4,25 × Brix kaufmännisch auf 0,1, °KMW daraus wie bei jeder
--   Öchsle-Messung (s112_kmw_aus_oechsle, Variante B) – die Stufe kommt weiter nur aus der °KMW-Spalte.
--   gemessen in °KMW oder °Oe: die Brix-Spalte bleibt leer; die App zeigt Brix = °Oe ÷ 4,25 als umgerechneten Wert.
--   (Abweichung vom Plan: kein Nachrechnen des Bestands – die Spalte trägt nur Messwerte. Ein Brix-Messwert lässt sich
--   aus seinem °Oe exakt zurückrechnen: 0,1 °Bx = 0,425 °Oe.)
-- Die Vorher-/Nachher-Werte an Umzug und Verschnitt bekommen keine Brix-Spalte: dort stehen Einheit und °Oe, das genügt.
-- Kein Schreibweg der App sendet in Teil 1 die Einheit 'brix' – das folgt mit Teil 2 (Eingabe, Anzeige, Einstellung).

-- ── 1. Umrechnung ────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE FUNCTION public.s112_oechsle_aus_brix(p_brix numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
SET search_path = public
AS $$
  -- °Oe = 4,25 × Brix, Brix zuvor auf 0,1, Ergebnis kaufmännisch auf 0,1 (numeric rundet ab ,5 weg von 0)
  SELECT CASE WHEN p_brix >= 0 AND p_brix < 1000
              THEN round(round(p_brix, 1) * 4.25, 1)
         END
$$;

CREATE FUNCTION public.s112_brix_aus_oechsle(p_oechsle numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE PARALLEL SAFE STRICT
SET search_path = public
AS $$
  -- Brix = °Oe ÷ 4,25, °Oe zuvor auf 0,1, Ergebnis kaufmännisch auf 0,1
  SELECT CASE WHEN p_oechsle >= 0 AND p_oechsle < 10000
              THEN round(round(p_oechsle, 1) / 4.25, 1)
         END
$$;
-- wie s112_oechsle_aus_kmw/s112_kmw_aus_oechsle: der Abgleich-Trigger läuft mit den Rechten des Schreibenden
REVOKE EXECUTE ON FUNCTION public.s112_oechsle_aus_brix(numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.s112_brix_aus_oechsle(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.s112_oechsle_aus_brix(numeric) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.s112_brix_aus_oechsle(numeric) TO authenticated, service_role;

-- ── 2. Einheit 'brix' zulassen (alle CHECKs auf die Einheit, auch Vorher-/Nachher-Spalten und die Einstellung) ───────
DO $kan488$
DECLARE
  r     record;
  c_alt constant text := 'ARRAY[''kmw''::text, ''oechsle''::text]';
  c_neu constant text := 'ARRAY[''kmw''::text, ''oechsle''::text, ''brix''::text]';
  v_n   integer := 0;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tab, c.conname, pg_get_constraintdef(c.oid) AS def
      FROM pg_constraint c
     WHERE c.connamespace = 'public'::regnamespace AND c.contype = 'c' AND position(c_alt IN pg_get_constraintdef(c.oid)) > 0
     ORDER BY 1::text, 2
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tab, r.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', r.tab, r.conname, replace(r.def, c_alt, c_neu));
    v_n := v_n + 1;
  END LOOP;
  IF v_n <> 12 THEN
    RAISE EXCEPTION 'KAN-488: 12 CHECKs auf die Mostgewicht-Einheit erwartet, % gefunden', v_n;
  END IF;
END
$kan488$;

-- ── 3. Brix-Spalte an den Tabellen mit Abgleich-Trigger ──────────────────────────────────────────────────────────────
DO $kan488$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ernte_parzellen', 'pressung_weingaerten', 'pressungen', 'reifemessungen', 'traubenverkauf', 'weinanalysen', 'weinausbau', 'zukauf_posten'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN brix numeric(4,1)', t);
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (brix IS NULL OR (mostgewicht_einheit = ''brix'' AND brix >= 0 AND brix <= 80))', t, t || '_brix_bereich_check');
    EXECUTE format('COMMENT ON COLUMN public.%I.brix IS %L', t,
      'KAN-488: Mostgewicht in °Bx, nur wenn in Brix gemessen (mostgewicht_einheit = brix); °Oe = 4,25 × Brix und °KMW rechnet s112_mostgewicht_abgleichen.');
  END LOOP;
END
$kan488$;

-- ── 4. Abgleich: vierte Spalte (Brix) ────────────────────────────────────────────────────────────────────────────────
-- Vollständige Neufassung. Neu: Einheit 'brix' und die Brix-Spalte (4. Argument; mit 3 Argumenten wie bisher).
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
  -- KAN-488: Einheit Brix ohne Brix-Wert
  IF v_einheit = 'brix' AND v_bx IS NULL AND v_sp_bx IS NOT NULL THEN
    IF v_oe IS NOT NULL AND NOT v_bx_neu THEN
      v_bx := public.s112_brix_aus_oechsle(v_oe);   -- Kopie mit Einheit und °Oe (RPCs der Kellerkette): der Messwert
                                                    -- lässt sich aus seinem °Oe exakt zurückrechnen
    ELSIF v_oe IS NOT NULL THEN
      v_einheit := 'oechsle';               -- gelöschtes Brix löscht nie °Oe
    ELSIF v_kmw IS NOT NULL THEN
      v_einheit := 'kmw';                   -- … und nie °KMW
    END IF;
  END IF;

  -- 2. andere Spalten rechnen (Bereich wie die CHECKs; außerhalb bleiben sie leer → CHECK lehnt ab;
  --    350 °Oe = 59,78 °KMW, 60 °KMW = 351,6 °Oe – die gerechnete Spalte bleibt immer im Bereich)
  IF v_einheit = 'brix' AND v_sp_bx IS NOT NULL THEN
    v_bx  := round(v_bx, 1);
    v_oe  := CASE WHEN v_bx BETWEEN 0 AND 80 THEN public.s112_oechsle_aus_brix(v_bx) END;
    v_kmw := CASE WHEN v_oe IS NOT NULL THEN public.s112_kmw_aus_oechsle(v_oe) END;
  ELSIF v_einheit IN ('oechsle', 'brix') THEN   -- 'brix' an einer Tabelle ohne Brix-Spalte: °Oe ist der gespeicherte Wert
    v_oe  := round(v_oe, 1);
    v_kmw := CASE WHEN v_oe BETWEEN 0 AND 350 THEN public.s112_kmw_aus_oechsle(v_oe) END;
    v_bx  := NULL;
  ELSIF v_einheit = 'kmw' THEN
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

-- ── 5. Trigger mit der Brix-Spalte neu anlegen ───────────────────────────────────────────────────────────────────────
DO $kan488$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('ernte_parzellen', 'klosterneuburger'), ('pressung_weingaerten', 'kmw'), ('pressungen', 'kmw_grad'), ('reifemessungen', 'kmw'),
      ('traubenverkauf', 'kmw_grad'), ('weinanalysen', 'kmw'), ('weinausbau', 'kmw'), ('zukauf_posten', 'kmw')) AS x(tab, kmw)
  LOOP
    EXECUTE format('DROP TRIGGER b_mostgewicht ON public.%I', r.tab);
    EXECUTE format('CREATE TRIGGER b_mostgewicht BEFORE INSERT OR UPDATE OF %I, oechsle, mostgewicht_einheit, brix ON public.%I '
                   'FOR EACH ROW EXECUTE FUNCTION public.s112_mostgewicht_abgleichen(%L, ''oechsle'', ''mostgewicht_einheit'', ''brix'')', r.kmw, r.tab, r.kmw);
  END LOOP;
END
$kan488$;
