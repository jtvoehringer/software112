// ── Verpackung im Export je Packstoff (KAN-492 Teil 2, 11.12.2026) ───────────────────────────────────────────────────
//
// Für die Rückverrechnung der ARA-Lizenzentgelte braucht der Betrieb die exportierten Verpackungsmengen in kg je
// Packstoff samt Exportpapieren (Antwort Hannes 11.12.2026); den Betrag bestimmt die ARA. Gerechnet wird je Position
// aus den Angaben der Füllung (Glas, Verschluss mit Material, Etikett in Gramm je Flasche – KAN-492 Teil 1) und dem
// Kartongewicht des Betriebs (6er- bzw. 12er-Karton):
//
//   Flaschen  = Menge (Einheit „Fl“) bzw. Menge × Flaschen je Karton (Einheit „Kiste“); „HL“ = lose Ware, ohne Verpackung
//   Kartons   = Menge („Kiste“) bzw. aufgerundet Flaschen ÷ Flaschen je Karton („Fl“ mit Angabe); nur 6er und 12er
//   Glasstopfen zählen zum Glas.
//
// Wie beim Gewicht (lib/export/gewicht.ts) gibt es KEINEN Schätzwert: Fehlt eine Angabe, ist der Wert des Packstoffs
// null, und der Auftrag nennt, was nachzutragen ist. Summen addieren die gerundeten Positionswerte.
// Für die Meldung zählt ein Auftrag erst, wenn die Ware das Land nachweislich verlassen hat (araStand).
// Isomorph, ohne '@/'-Importe (node:test).

// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { rund } from '../zahl/runden.ts'
// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { fmtNum } from '../format.ts'

export const PACKSTOFFE = ['glas', 'karton', 'kork', 'aluminium', 'kunststoff', 'etikett'] as const
export type Packstoff = typeof PACKSTOFFE[number]

export const PACKSTOFF_NAME: Record<Packstoff, string> = {
  glas: 'Glas (Flaschen, Glasstopfen)',
  karton: 'Karton',
  kork: 'Kork (Verschluss)',
  aluminium: 'Aluminium (Schraubverschluss)',
  kunststoff: 'Kunststoff (Verschluss)',
  etikett: 'Papier (Etiketten)',
}

/** Nachkommastellen der Verpackungsmengen in kg */
export const PACKSTOFF_STELLEN = 3

export type VerpackungFuellung = {
  id?: unknown; name?: unknown; jahrgang?: unknown
  glas_g?: unknown; verschluss_material?: unknown; verschluss_g?: unknown; etikett_g?: unknown
}

export type VerpackungPosition = {
  menge?: unknown
  einheit?: unknown
  flaschen_je_karton?: unknown
  fuellung?: VerpackungFuellung | null
}

export type KartonGewichte = { karton_6_g?: unknown; karton_12_g?: unknown }

export type Mengen = Record<Packstoff, number | null>

export type PositionsVerpackung = {
  /** Anzahl Flaschen (null bei loser Ware bzw. unbekannt) */
  flaschen: number | null
  /** Anzahl Kartons (null: nicht bestimmbar bzw. ohne Karton) */
  kartons: number | null
  /** kg je Packstoff; null = Angabe fehlt, 0 = kommt in der Position nicht vor */
  kg: Mengen
  /** Was fehlt (für den Hinweis am Auftrag) */
  fehlt: ('menge' | 'kiste' | 'fuellung' | 'glas' | 'verschluss' | 'etikett' | 'karton_gewicht' | 'karton_groesse' | 'karton_unbekannt')[]
}

const zahl = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : null
}
const positiv = (v: unknown): number | null => {
  const n = zahl(v)
  return n !== null && n > 0 ? n : null
}
const kg = (stueck: number, gramm: number): number => rund((stueck * gramm) / 1000, PACKSTOFF_STELLEN)
const leer = (wert: number | null): Mengen => ({ glas: wert, karton: wert, kork: wert, aluminium: wert, kunststoff: wert, etikett: wert })

const VERSCHLUSS_PACKSTOFF: Record<string, Packstoff> = { kork: 'kork', aluminium: 'aluminium', kunststoff: 'kunststoff', glas: 'glas' }

/** Verpackung einer Exportposition */
export function positionsVerpackung(p: VerpackungPosition, karton: KartonGewichte): PositionsVerpackung {
  const menge = positiv(p.menge)
  if (menge === null) return { flaschen: null, kartons: null, kg: leer(null), fehlt: ['menge'] }
  const einheit = String(p.einheit ?? 'Fl')
  // lose Ware: keine Verkaufsverpackung – Gebinde gehören nicht in die Flaschenrechnung
  if (einheit === 'HL') return { flaschen: null, kartons: null, kg: leer(0), fehlt: [] }

  const je = zahl(p.flaschen_je_karton)
  const jeGueltig = je !== null && Number.isInteger(je) && je >= 1 && je <= 60
  if (einheit === 'Kiste' && !jeGueltig) return { flaschen: null, kartons: null, kg: leer(null), fehlt: ['kiste'] }
  const flaschen = einheit === 'Kiste' ? menge * (je as number) : menge
  const fehlt: PositionsVerpackung['fehlt'] = []
  const erg = leer(0)

  // Karton: Einheit „Kiste“ = Menge Kartons; Einheit „Fl“ nur mit „Flaschen je Karton“ (aufgerundet)
  let kartons: number | null = null
  if (!jeGueltig) {
    erg.karton = null
    fehlt.push('karton_unbekannt')
  } else {
    kartons = einheit === 'Kiste' ? menge : Math.ceil(flaschen / (je as number))
    const gewicht = je === 6 ? positiv(karton.karton_6_g) : je === 12 ? positiv(karton.karton_12_g) : null
    if (je !== 6 && je !== 12) { erg.karton = null; fehlt.push('karton_groesse') }
    else if (gewicht === null) { erg.karton = null; fehlt.push('karton_gewicht') }
    else erg.karton = kg(kartons, gewicht)
  }

  const f = p.fuellung
  if (!f) {
    erg.glas = erg.kork = erg.aluminium = erg.kunststoff = erg.etikett = null
    fehlt.push('fuellung')
    return { flaschen, kartons, kg: erg, fehlt }
  }
  const glas = positiv(f.glas_g)
  const etikett = positiv(f.etikett_g)
  const verschluss = positiv(f.verschluss_g)
  const stoff = VERSCHLUSS_PACKSTOFF[String(f.verschluss_material ?? '')] ?? null
  if (glas === null) { erg.glas = null; fehlt.push('glas') }
  else erg.glas = kg(flaschen, glas)
  if (etikett === null) { erg.etikett = null; fehlt.push('etikett') }
  else erg.etikett = kg(flaschen, etikett)
  if (verschluss === null || stoff === null) {
    // ohne Material ist offen, zu welchem Packstoff der Verschluss zählt – alle Verschluss-Packstoffe bleiben offen,
    // das Glas ebenfalls (ein Glasstopfen käme dazu)
    erg.kork = erg.aluminium = erg.kunststoff = null
    erg.glas = null
    fehlt.push('verschluss')
  } else if (stoff === 'glas') {
    if (erg.glas !== null) erg.glas = rund(erg.glas + kg(flaschen, verschluss), PACKSTOFF_STELLEN)
  } else {
    erg[stoff] = kg(flaschen, verschluss)
  }
  return { flaschen, kartons, kg: erg, fehlt }
}

export type SendungsVerpackung = {
  positionen: PositionsVerpackung[]
  /** Summe je Packstoff; null, sobald einer Position die Angabe fehlt */
  kg: Mengen
  /** Summe aller Packstoffe; null, sobald ein Packstoff offen ist */
  gesamtKg: number | null
  flaschen: number
  kartons: number
  vollstaendig: boolean
  /** Was nachzutragen ist (leer, wenn vollständig) */
  hinweise: string[]
  /** Füllungen mit fehlenden Verpackungsangaben (je Füllung einmal) – der Auftrag verlinkt sie zum Nachtragen */
  ohneAngaben: { id: string | null; name: string }[]
}

/** Verpackung einer Sendung: Summen aus den gerundeten Positionswerten */
export function sendungsVerpackung(positionen: readonly VerpackungPosition[], karton: KartonGewichte): SendungsVerpackung {
  const pos = positionen.map(p => positionsVerpackung(p, karton))
  const summe = leer(0)
  for (const stoff of PACKSTOFFE) {
    summe[stoff] = pos.some(p => p.kg[stoff] === null) ? null : rund(pos.reduce((s, p) => s + (p.kg[stoff] ?? 0), 0), PACKSTOFF_STELLEN)
  }
  const vollstaendig = pos.length > 0 && PACKSTOFFE.every(s => summe[s] !== null)
  const gruende = new Set(pos.flatMap(p => p.fehlt))
  const ohneAngaben: { id: string | null; name: string }[] = []
  positionen.forEach((p, i) => {
    if (!p.fuellung || !pos[i].fehlt.some(f => f === 'glas' || f === 'verschluss' || f === 'etikett')) return
    const id = typeof p.fuellung.id === 'string' && p.fuellung.id ? p.fuellung.id : null
    const name = [p.fuellung.name, p.fuellung.jahrgang].map(x => (x === null || x === undefined ? '' : String(x).trim())).filter(Boolean).join(' ')
    if (!name && !id) return
    if (!ohneAngaben.some(o => (id ? o.id === id : o.id === null && o.name === name))) ohneAngaben.push({ id, name: name || 'Füllung ohne Namen' })
  })
  const hinweise: string[] = []
  if (ohneAngaben.length > 0) {
    hinweise.push(`Bei ${ohneAngaben.map(o => `„${o.name}“`).join(', ')} fehlen Angaben zur Verpackung (Glas, Verschluss mit Material bzw. Etikett).`)
  } else if (gruende.has('glas') || gruende.has('verschluss') || gruende.has('etikett')) {
    hinweise.push('Bei mindestens einer Füllung fehlen Angaben zur Verpackung (Glas, Verschluss mit Material bzw. Etikett).')
  }
  if (gruende.has('fuellung')) hinweise.push('Mindestens eine Position hat keine Füllung – ihre Verpackung lässt sich nicht berechnen.')
  if (gruende.has('kiste')) hinweise.push('Bei der Einheit „Kiste“ fehlen die Flaschen je Karton.')
  if (gruende.has('karton_unbekannt')) hinweise.push('Bei mindestens einer Position fehlen die Flaschen je Karton – die Zahl der Kartons ist offen.')
  if (gruende.has('karton_groesse')) hinweise.push('Ein Kartongewicht ist nur für 6er- und 12er-Kartons hinterlegt – andere Größen bitte von Hand ergänzen.')
  if (gruende.has('karton_gewicht')) hinweise.push('In den Betriebseinstellungen fehlt das Gewicht des Kartons (6er bzw. 12er).')
  if (gruende.has('menge')) hinweise.push('Mindestens eine Position hat keine Menge.')
  return {
    positionen: pos,
    kg: summe,
    gesamtKg: vollstaendig ? rund(PACKSTOFFE.reduce((s, stoff) => s + (summe[stoff] ?? 0), 0), PACKSTOFF_STELLEN) : null,
    flaschen: pos.reduce((s, p) => s + (p.flaschen ?? 0), 0),
    kartons: pos.reduce((s, p) => s + (p.kartons ?? 0), 0),
    vollstaendig,
    hinweise,
    ohneAngaben,
  }
}

export type AraAuftrag = {
  status?: string | null
  storniert_am?: string | null
  /** 'inland' | 'eu' | 'drittland' | null (lieferfall().gebiet) */
  gebiet?: string | null
  /** Anzahl erfasster Ausfuhr- bzw. Gelangensnachweise */
  nachweise?: number | null
}

/**
 * Zählt der Auftrag für die Meldung der exportierten Verpackung? Ab „Versendet“, mit Ausfuhr- bzw. Gelangensnachweis,
 * Lieferung in die EU oder ein Drittland (Antwort Hannes: EU-Lieferung = Export), nicht storniert.
 */
export function araStand(a: AraAuftrag): { zaehlt: boolean; grund: string | null } {
  if (a.storniert_am) return { zaehlt: false, grund: 'Der Exportauftrag ist storniert.' }
  if (a.gebiet === 'inland') return { zaehlt: false, grund: 'Lieferung im Inland – die Verpackung bleibt in Österreich.' }
  if (a.gebiet !== 'eu' && a.gebiet !== 'drittland') return { zaehlt: false, grund: 'Das Zielland fehlt.' }
  if (a.status !== 'versendet' && a.status !== 'abgeschlossen') return { zaehlt: false, grund: 'Zählt erst ab „Versendet“.' }
  if (!((a.nachweise ?? 0) > 0)) return { zaehlt: false, grund: 'Es fehlt der Ausfuhr- bzw. Gelangensnachweis – ohne Nachweis keine Rückverrechnung.' }
  return { zaehlt: true, grund: null }
}

/** Prüfung des Datums „gemeldet am“ (JJJJ-MM-TT, nicht in der Zukunft); null = in Ordnung */
export function araGemeldetFehler(datum: unknown, heute: string): string | null {
  if (typeof datum !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(datum) || Number.isNaN(Date.parse(`${datum}T00:00:00Z`))) return 'Bitte ein gültiges Datum angeben.'
  if (datum > heute) return 'Das Datum der Meldung darf nicht in der Zukunft liegen.'
  return null
}

/** kg für die Anzeige: deutsches Komma, drei Stellen; „–“ wenn offen */
export function packstoffKgText(wert: number | null | undefined): string {
  if (wert === null || wert === undefined) return '–'
  return fmtNum(rund(wert, PACKSTOFF_STELLEN), PACKSTOFF_STELLEN)
}
