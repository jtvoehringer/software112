-- KAN-488 Teil 2 (30.11.2026): Abgleich des Mostgewichts – die Brix-Spalte folgt einem geänderten °Oe
--
-- Die App und die RPCs der Kellerkette schreiben weiterhin nur °KMW, °Oe und die gemessene Einheit (mostgewichtSpalten,
-- s112_mostzeile_anlegen, s112_zukauf_buchen, s112_verschnitt_buchen …). Bei Einheit 'brix' füllt der Trigger die
-- Brix-Spalte aus dem °Oe (der Messwert lässt sich daraus exakt zurückrechnen) – bisher nur beim INSERT und beim Wechsel
-- der Einheit. Wurde eine Brix-Messung auf einen anderen Brix-Wert geändert (Einheit bleibt 'brix', Brix-Spalte nicht
-- mitgegeben), gewann der alte Brix-Wert. Jetzt gilt in diesem Fall das neue °Oe.
-- Sonst unverändert gegenüber 20261130112006_kan488a_brix; keine Datenänderung, Trigger bleiben.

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
  -- KAN-488 Teil 2: Einheit Brix, die Brix-Spalte wurde nicht mitgegeben, aber °Oe ist neu – App und RPCs schreiben nur
  -- °KMW, °Oe und die Einheit (Messwert 20 → 21 °Bx kommt als 85,0 → 89,3 °Oe). Ohne diesen Zweig rechnete Abschnitt 2
  -- aus dem alten Brix-Wert zurück und die Änderung ginge verloren.
  IF TG_OP = 'UPDATE' AND v_einheit = 'brix' AND v_sp_bx IS NOT NULL AND NOT v_bx_neu AND v_oe_neu AND v_oe IS NOT NULL THEN
    v_bx := public.s112_brix_aus_oechsle(v_oe);
  END IF;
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
