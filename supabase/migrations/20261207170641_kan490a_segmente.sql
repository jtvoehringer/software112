-- KAN-490 (07.12.2026): neue Kundensegmente – Winzer (ersetzt Weinhauer), LEH und Hotel
--
-- Entscheidungen Jörgen (Chat, 07.12.2026): Kontakte bekommen „Winzer“ und „LEH“; Firmen „LEH“ und „Hotel“; „Weinhauer“ wird
-- überall zu „Winzer“. Hier nur die neuen Werte des Typs – ein neuer Enum-Wert ist erst nach dem Abschluss dieser
-- Transaktion verwendbar, die Umstellung des Bestands (weinhauer → winzer) folgt deshalb als eigene Migration.
-- Welche Werte bei Kontakten bzw. Firmen wählbar sind, regelt die App (SEGMENTE_KONTAKT / SEGMENTE_FIRMA in
-- src/lib/crm/types.ts); entfernen lassen sich Werte aus einem Enum nicht. Keine Datenänderung.

ALTER TYPE public.kundensegment ADD VALUE IF NOT EXISTS 'winzer';
ALTER TYPE public.kundensegment ADD VALUE IF NOT EXISTS 'leh';
ALTER TYPE public.kundensegment ADD VALUE IF NOT EXISTS 'hotel';
