// ── Weinexport: Begleitdokument nach Delegierter VO (EU) 2018/273 (KAN-451 Teil B, 11.12.2026 – Epic KAN-431) ──────────
//
// Art. 10 und Anhang V der Delegierten Verordnung (EU) 2018/273: Angaben, die ein Begleitdokument für die Beförderung
// von Weinbauerzeugnissen tragen muss (Abschnitt A), Codes für Weinbauzone und Behandlung (Abschnitt B Nr. 2.1 e) und
// der Ausfuhrvermerk (Abschnitt D). Ersetzt das „alte Muster“ (Art v1v2), das auf der aufgehobenen VO (EG) 436/2009
// beruhte.
//
// Entscheidungen Jörgen 11.12.2026 (alle A):
//  1. Ohne Bezugsnummer aus einem amtlichen System (MVV-Code bzw. ARC) ist das Dokument KEIN gültiges Begleitdokument
//     (KAN-417 A.2: der Stempel-Weg endete am 31.12.2020). Es bleibt druckbar, trägt dann aber – auch im Druck – den
//     Vermerk „Entwurf“. Wer den MVV-Code in Österreich vergibt, ist offen (Auskunft Zollamt/BKI steht aus).
//  2. Der Vermerk für kleine Weinerzeuger ist der feste Wortlaut des § 45 Abs. 2 Schaumweinsteuergesetz (Stand RIS/
//     Jusline 11.12.2026: Verweis auf Art. 40 der Richtlinie 2008/118/EG). Er steht nur, wenn der Betrieb als kleiner
//     Weinerzeuger geführt ist UND das Verfahren „steuerrechtlich freier Verkehr“ gewählt ist – nie von Hand änderbar.
//  3. Das alte Muster ist an neuen Aufträgen nicht mehr wählbar, an bestehenden bleibt es druckbar.
//
// NICHT enthalten: welches Dokument in welchem Fall gilt, die Bescheinigung von g.U./g.g.A., Jahrgang und Rebsorte
// (Art. 11 und 12), die Ausfuhrbescheinigung (Anhang VI) und die Vergabe des MVV-Codes. Was die Software nicht sicher
// weiß (Kategorie, Behandlungscode), bleibt leer und wird von Hand eingetragen – nie geschätzt.
// Isomorph und ohne '@/'-Importe (node:test).

// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { knZiffern } from './grunddaten.ts'

export const BEGLEITDOKUMENT_TITEL = 'Begleitdokument für die Beförderung von Weinbauerzeugnissen'
export const BEGLEITDOKUMENT_RECHTSGRUNDLAGE = 'Art. 10 und Anhang V der Delegierten Verordnung (EU) 2018/273'

/** Steht im Kopf des Dokuments – auch im Druck –, solange die Bezugsnummer fehlt (Entscheidung 1A) */
export const ENTWURF_VERMERK = 'Entwurf – ohne MVV-Code bzw. ARC kein gültiges Begleitdokument'

/** § 45 Abs. 2 Schaumweinsteuergesetz – fester Wortlaut (Entscheidung 2A) */
export const KLEINERZEUGER_VERMERK = 'Wein des steuerrechtlich freien Verkehrs – Kleiner Weinerzeuger gemäß Art. 40 der Richtlinie 2008/118/EG des Rates vom 16. Dezember 2008'

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export type Bezugsnummer = { art: 'MVV-Code' | 'ARC'; nummer: string }

/**
 * Bezugsnummer der Sendung (Anhang V Abschnitt A, erste Angabe): der MVV-Code, sonst die ARC-Nummer aus EMCS.
 * null = keine – das Dokument ist dann ein Entwurf. Die Referenz des Auftrags ist KEINE Bezugsnummer.
 */
export function bezugsnummer(a: { mvv_code?: unknown; emcs_arc_nummer?: unknown }): Bezugsnummer | null {
  const mvv = text(a.mvv_code)
  if (mvv) return { art: 'MVV-Code', nummer: mvv }
  const arc = text(a.emcs_arc_nummer)
  if (arc) return { art: 'ARC', nummer: arc }
  return null
}

export function istEntwurf(a: { mvv_code?: unknown; emcs_arc_nummer?: unknown }): boolean {
  return bezugsnummer(a) === null
}

/** Vermerk für kleine Weinerzeuger: nur Betrieb = kleiner Weinerzeuger UND Verfahren „freier Verkehr“; sonst null */
export function kleinerzeugerVermerk(e: { kleinerWeinerzeuger: unknown; verfahren: unknown }): string | null {
  return e.kleinerWeinerzeuger === true && e.verfahren === 'freier_verkehr' ? KLEINERZEUGER_VERMERK : null
}

/** '2026-12-11…' → '11.12.2026' (rein aus dem Text, ohne Zeitzone); sonst null */
function tagText(d: unknown): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(d))
  return m ? `${m[3]}.${m[2]}.${m[1]}` : null
}

export type Ausfuhrvermerk = { text: string; vollstaendig: boolean }

/**
 * Ausfuhrvermerk nach Anhang V Abschnitt D (Art. 13 Abs. 2) – nur bei Lieferungen in ein Drittland, sonst null.
 * Fehlen MRN oder Datum der Ausfuhranmeldung, bleiben Lücken zum Eintragen von Hand.
 */
export function ausfuhrvermerk(e: { gebiet: unknown; mrn: unknown; datum: unknown }): Ausfuhrvermerk | null {
  if (e.gebiet !== 'drittland') return null
  const mrn = text(e.mrn)
  const tag = tagText(e.datum)
  return { text: `Ausgeführt: Ausfuhranmeldung Nr. ${mrn || '……………………'} vom ${tag ?? '……………'}`, vollstaendig: !!mrn && !!tag }
}

/** Österreich gehört zur Gänze zur Weinbauzone B (Anhang VII Anlage 1 VO (EU) 1308/2013); anderes Ursprungsland → null */
export function weinbauzone(ursprungsland: unknown): 'B' | null {
  const land = text(ursprungsland).toUpperCase()
  return land === '' || land === 'AT' ? 'B' : null
}

/** Behandlungscodes nach Anhang V Abschnitt B Nr. 2.1 e ii – zum Eintragen von Hand, die Software leitet keinen ab */
export const BEHANDLUNGSCODES: readonly { code: number; text: string }[] = [
  { code: 0, text: 'keine der folgenden Behandlungen' },
  { code: 1, text: 'angereichert' },
  { code: 2, text: 'gesäuert' },
  { code: 3, text: 'entsäuert' },
  { code: 4, text: 'gesüßt' },
  { code: 5, text: 'Zusatz von Weinalkohol' },
  { code: 6, text: 'Zusatz eines Erzeugnisses aus einer anderen geografischen Einheit als angegeben' },
  { code: 7, text: 'Zusatz eines Erzeugnisses aus einer anderen Rebsorte als angegeben' },
  { code: 8, text: 'Zusatz eines Erzeugnisses aus einem anderen Erntejahr als angegeben' },
  { code: 9, text: 'unter Verwendung von Eichenholzstücken hergestellt' },
  { code: 10, text: 'neues önologisches Verfahren zu Versuchszwecken' },
  { code: 11, text: 'Alkoholgehalt korrigiert' },
  { code: 12, text: 'andere Behandlung, näher zu erläutern' },
]

/** KN-Code in der üblichen Schreibweise: '22042138' → '2204 21 38' ('' ohne Ziffern) */
export function knText(kn: unknown): string {
  const z: string = knZiffern(kn)
  return [z.slice(0, 4), z.slice(4, 6), z.slice(6, 8), z.slice(8)].filter(Boolean).join(' ')
}

/** Art des Transportmittels in der Schreibweise des Anhangs V (Lastkraftwagen, Waggon, Flugzeug, Schiff); sonst der Text */
export function transportmittel(transportArt: unknown): string | null {
  const t = text(transportArt)
  const bekannt: Record<string, string> = { lkw: 'Lastkraftwagen', bahn: 'Waggon', flugzeug: 'Flugzeug', schiff: 'Schiff' }
  return bekannt[t.toLowerCase()] ?? (t || null)
}

export type BegleitdokumentPruefung = {
  mvv_code?: unknown
  emcs_arc_nummer?: unknown
  versanddatum?: unknown
  transport_art?: unknown
  gebiet: unknown
  ausfuhr_mrn?: unknown
  ausfuhr_anmeldung_datum?: unknown
  versenderName?: unknown
  versenderAnschrift?: unknown
  empfaengerName?: unknown
  empfaengerAnschrift?: unknown
}

/**
 * Was dem Dokument selbst noch fehlt (zusätzlich zur Hinweisliste des Auftrags) – nur am Bildschirm, blockiert nichts.
 * Der erste Eintrag ist immer der fehlende MVV-Code bzw. ARC, wenn das Dokument ein Entwurf ist.
 */
export function begleitdokumentFehlt(e: BegleitdokumentPruefung): string[] {
  const aus: string[] = []
  if (istEntwurf(e)) aus.push('MVV-Code bzw. ARC fehlt – ohne Bezugsnummer ist das Dokument ein Entwurf und kein gültiges Begleitdokument (Kasten „Verbrauchsteuer und Begleitdokument“ am Auftrag).')
  if (!text(e.versenderName) || !text(e.versenderAnschrift)) aus.push('Name bzw. Anschrift des Betriebs fehlt (Betrieb › Einstellungen).')
  if (!text(e.empfaengerName)) aus.push('Empfänger fehlt.')
  if (!text(e.empfaengerAnschrift)) aus.push('Anschrift des Empfängers fehlt (Straße, PLZ und Ort am Kontakt bzw. an der Firma).')
  if (!text(e.transport_art)) aus.push('Transportart fehlt.')
  if (!tagText(e.versanddatum)) aus.push('Versanddatum (Beginn der Beförderung) fehlt.')
  const vermerk = ausfuhrvermerk({ gebiet: e.gebiet, mrn: e.ausfuhr_mrn, datum: e.ausfuhr_anmeldung_datum })
  if (vermerk && !vermerk.vollstaendig) aus.push('Nummer bzw. Datum der Ausfuhranmeldung fehlt – der Ausfuhrvermerk hat Lücken zum Eintragen von Hand.')
  aus.push('Kategorie des Weinbauerzeugnisses und Behandlungscode je Position von Hand eintragen – software:112 leitet sie nicht ab.')
  return aus
}

/**
 * Hinweisliste des Dokuments und des Auftrags zusammenführen: Nennt das Dokument eine Angabe schon genauer
 * (Versanddatum mit „Beginn der Beförderung“), entfällt der allgemeine Hinweis des Auftrags – sonst steht
 * dieselbe Lücke zweimal in der Liste (Befund Vorschau 11.12.2026).
 */
export function hinweiseZusammen(dokument: string[], auftrag: string[]): string[] {
  const hatVersanddatum = dokument.some(t => /^Versanddatum\b/.test(t))
  const rest = auftrag.filter(t => !(hatVersanddatum && /^Versanddatum fehlt/.test(t)))
  return [...new Set([...dokument, ...rest])]
}
