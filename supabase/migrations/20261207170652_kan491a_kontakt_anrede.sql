-- KAN-491 (07.12.2026): Kontakte – Geschlecht (Herr/Frau), „per Du“ und Anrede für den Newsletter
--
-- Entscheidungen Jörgen (Chat, 07.12.2026): männlich/weiblich reicht (kein Gendern); per Sie „Sehr geehrter Herr … /
-- Sehr geehrte Frau …“, per Du das Feld „Anrede“ (z. B. „Lieber Robert“). Es gibt keine Ersatzanrede: ohne Geschlecht
-- hat ein Kontakt keine Anrede und wird zur Überarbeitung vorgelegt (Kontaktliste, Morgenbericht).
--   geschlecht  'm' | 'w', leer = nicht festgelegt (die App belegt es bei eindeutigem Vornamen vor)
--   per_du      Standard false (per Sie)
--   anrede      freier Text, nur bei per Du verwendet, höchstens 80 Zeichen
-- Keine Datenänderung am Bestand (die Vorbelegung aus dem Vornamen folgt als eigene Datenkorrektur mit Vorschau).
-- Werden die Personendaten eines Kontakts gelöscht (s112_kontakt_personendaten_loeschen setzt anonymisiert_am), leert
-- ein Trigger auch diese drei Angaben – die Anrede enthält in der Regel den Vornamen.

ALTER TABLE public.kontakte
  ADD COLUMN geschlecht text,
  ADD COLUMN per_du boolean NOT NULL DEFAULT false,
  ADD COLUMN anrede text;

ALTER TABLE public.kontakte
  ADD CONSTRAINT kontakte_geschlecht_check CHECK (geschlecht IS NULL OR geschlecht IN ('m', 'w')),
  ADD CONSTRAINT kontakte_anrede_laenge CHECK (anrede IS NULL OR char_length(anrede) BETWEEN 1 AND 80);

COMMENT ON COLUMN public.kontakte.geschlecht IS 'KAN-491: m = Herr, w = Frau, NULL = nicht festgelegt (dann keine Anrede – Kontakt ist zu überarbeiten).';
COMMENT ON COLUMN public.kontakte.per_du IS 'KAN-491: per Du (Anrede aus dem Feld anrede bzw. „Lieber/Liebe Vorname“), sonst per Sie („Sehr geehrter Herr/Sehr geehrte Frau …“).';
COMMENT ON COLUMN public.kontakte.anrede IS 'KAN-491: eigene Anrede bei per Du, z. B. „Lieber Robert“; bei per Sie ohne Wirkung.';

CREATE FUNCTION public.s112_kontakt_anrede_leeren()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- mit den Personendaten gehen auch Geschlecht, „per Du“ und die Anrede
  NEW.geschlecht := NULL;
  NEW.per_du := false;
  NEW.anrede := NULL;
  RETURN NEW;
END
$$;
REVOKE EXECUTE ON FUNCTION public.s112_kontakt_anrede_leeren() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER b_anrede_leeren BEFORE UPDATE OF anonymisiert_am ON public.kontakte
  FOR EACH ROW WHEN (NEW.anonymisiert_am IS NOT NULL AND OLD.anonymisiert_am IS NULL)
  EXECUTE FUNCTION public.s112_kontakt_anrede_leeren();
