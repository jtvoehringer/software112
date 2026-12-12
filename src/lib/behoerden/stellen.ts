// ── Behördenmeldungen nach Stelle (KAN-471, BKI-Sitzung 16.11.2026) ────────────────────────────────────────────────
//
// Die Übersicht „Behördenmeldungen“ (Auswertungen › Behörden, Dashboard › Fristen) war nach Themen gegliedert
// (Ernte & Lese, Kellerbuch …); gesucht wird aber nach der Stelle, die das Dokument verlangt: „Was will die BKI,
// was die Bio-Kontrollstelle?“. Jede Meldung steht unter genau EINER Stelle – der Hauptempfängerin; weitere
// Empfänger nennt weiterhin der Text `behoerde` des Katalog-Eintrags in der Zeile.
//
// Isomorph (ohne Laufzeit-Importe): nutzbar in Server- und Client-Komponenten und in node:test.
// Neue Meldung im Katalog → hier eintragen; der Typ Record<MeldungsId, …> lässt die Übersetzung sonst scheitern.

import type { MeldungsId } from './katalog'

export type Stelle = 'bki' | 'bundesamt' | 'ama' | 'bio' | 'pflanzenschutz' | 'finanzamt' | 'zoll' | 'svs' | 'ara'

/** Reihenfolge der Überschriften = Reihenfolge dieser Liste */
/** kurz = Beschriftung der Sprungleiste (KAN-471 Nebenbefund, 19.11.2026) */
export const STELLEN: readonly { id: Stelle; label: string; kurz: string }[] = [
  { id: 'bki', label: 'Bundeskellereiinspektion (BKI)', kurz: 'BKI' },
  { id: 'bundesamt', label: 'Bundesamt für Weinbau', kurz: 'Bundesamt' },
  { id: 'ama', label: 'AMA', kurz: 'AMA' },
  { id: 'bio', label: 'Bio-Kontrollstelle', kurz: 'Bio' },
  { id: 'pflanzenschutz', label: 'Pflanzenschutz (Landwirtschaftskammer / Landesbehörde)', kurz: 'Pflanzenschutz' },
  { id: 'finanzamt', label: 'Finanzamt', kurz: 'Finanzamt' },
  { id: 'zoll', label: 'Zoll', kurz: 'Zoll' },
  { id: 'svs', label: 'SVS', kurz: 'SVS' },
  { id: 'ara', label: 'ARA (Verpackung)', kurz: 'ARA' },   // KAN-492: keine Behörde, aber eine Stelle, die Mengen verlangt
]

export const STELLE_JE_MELDUNG: Record<MeldungsId, Stelle> = {
  // Ernte & Lese
  erntemeldung: 'bki',
  lesedaten: 'bki',
  bestandsmeldung: 'bki',
  bsm: 'bki',
  'bsm-kontrolljournal': 'bki',
  'bki-traubenverkauf': 'bki',
  // Pflanzenschutz & Düngung
  'psm-aufzeichnung': 'pflanzenschutz',
  'psm-uebermittlung': 'pflanzenschutz',
  'psm-mittelverbrauch': 'pflanzenschutz',
  'cu-bilanz': 'bio',
  'cu-bilanz-behandlungen': 'bio',
  naehrstoffbilanz: 'ama',
  'naehrstoffbilanz-weingarten': 'ama',
  'rueckverfolgung-weingarten': 'bio',
  // Weinverkehr & Export
  transportbescheinigung: 'bki',
  transportbescheinigungen: 'bki',
  pruefnummernantrag: 'bundesamt',
  'dac-antraege': 'bundesamt',
  exportauftrag: 'zoll',
  'emcs-datenblatt': 'zoll',
  begleitdokument: 'zoll',   // KAN-451: Begleitdokument nach VO (EU) 2018/273
  exportauftraege: 'zoll',
  'zusammenfassende-meldung': 'finanzamt',
  'ara-verpackung': 'ara',   // KAN-492
  // Kellerbuch
  'keller-behandlungen': 'bki',
  'keller-behandlungen-alle': 'bki',
  gebindeverzeichnis: 'bki',
  weinbuch: 'bki',
  'weinbuch-sammlung': 'bki',
  'blend-protokoll': 'bki',
  'besondere-konten': 'bki',
  'keller-auswertungen': 'bki',
  rueckverfolgung: 'bki',
  'rueckverfolgung-vorwaerts': 'bki',
  'bki-besondere-konten': 'bki',
  'bki-rv-eingang': 'bki',
  'bki-rv-ausgang': 'bki',
  'bki-verkauf': 'bki',
  'bki-einkauf': 'bki',
  'bki-tbs': 'bki',
  'bki-lagerstand': 'bki',
  'bki-lagerbewegungen': 'bki',
  'bki-betriebsdaten': 'bki',
  'bki-gebindeverzeichnis': 'bki',
  'bki-weingaerten': 'bki',
  'bki-qualitaetsstufen': 'bki',
  'bki-erzeugnisse': 'bki',
  'bki-buchungsarten': 'bki',
  aenderungsprotokoll: 'bki',
  // Buchhaltung & Steuer
  uva: 'finanzamt',
  'ea-journal': 'finanzamt',
  kassabuch: 'finanzamt',
  rechnungsausgangsjournal: 'finanzamt',
  belegverzeichnis: 'finanzamt',
  anlagenverzeichnis: 'finanzamt',
  'svs-einheitswerte': 'svs',
  // Flächen & Kataster
  flaechenverzeichnis: 'ama',
}

/** Beschriftung der Sprungleiste je Gruppe (Stelle bzw. „Weitere“) */
export function stelleKurz(gruppe: string): string {
  return STELLEN.find(s => s.id === gruppe)?.kurz ?? 'Weitere'
}

/** Zeile unter der Überschrift einer Stelle: „21 Dokumente · 6 Pflicht“ (Pflicht nur, wenn vorhanden) */
export function stelleZaehler(eintraege: readonly { pflicht: boolean }[]): string {
  const n = eintraege.length
  const p = eintraege.filter(e => e.pflicht).length
  return `${n} ${n === 1 ? 'Dokument' : 'Dokumente'}${p > 0 ? ` · ${p} Pflicht` : ''}`
}

/** localStorage-Schlüssel: welche Stellen der Übersicht zuletzt offen waren (nur dieser Browser) */
export const KLAPP_SPEICHER = 's112.behoerden.offen'

/**
 * Gemerkte offene Stellen aus dem localStorage-Wert – nur Zeichenketten aus `erlaubt` (vorhandene Gruppen), alles
 * andere (kaputtes JSON, fremde Werte, null) ergibt den Ausgangszustand: alle zu.
 */
export function offeneStellenAus(roh: string | null | undefined, erlaubt: readonly string[]): string[] {
  if (!roh) return []
  let wert: unknown
  try { wert = JSON.parse(roh) } catch { return [] }
  if (!Array.isArray(wert)) return []
  return erlaubt.filter(g => wert.includes(g))
}

export function stelleVon(id: string): Stelle | null {
  return (STELLE_JE_MELDUNG as Record<string, Stelle | undefined>)[id] ?? null
}

/**
 * Einträge nach Stelle gliedern: Reihenfolge der Stellen wie STELLEN, darin Pflichtmeldungen zuerst, sonst die
 * Reihenfolge des Katalogs (stabil). Leere Stellen entfallen. Ein Eintrag ohne Zuordnung (dürfte es wegen des
 * Typs nicht geben) landet unter „Weitere“, damit er nie aus der Übersicht verschwindet.
 */
export function nachStelle<E extends { id: string; pflicht: boolean }>(eintraege: readonly E[]): { gruppe: string; label: string; eintraege: E[] }[] {
  const gruppen = [...STELLEN.map(s => ({ gruppe: s.id as string, label: s.label })), { gruppe: 'weitere', label: 'Weitere' }]
  return gruppen
    .map(g => {
      const liste = eintraege.filter(e => (stelleVon(e.id) ?? 'weitere') === g.gruppe)
      return { ...g, eintraege: [...liste.filter(e => e.pflicht), ...liste.filter(e => !e.pflicht)] }
    })
    .filter(g => g.eintraege.length > 0)
}
