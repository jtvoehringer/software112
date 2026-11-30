// Zustand der Mostgewicht-Eingabe (gekoppelte Felder °KMW/°Oe, seit KAN-488 auch °Bx) – KAN-128 Teil A, S4 (26.09.2026)
//
// Reine Funktionen ohne React, damit node:test (scripts/tests/mostgewicht-eingabe.test.mjs) die
// Regeln der Komponente src/components/wein/MostgewichtEingabe.tsx prüfen kann:
//  - Das zuletzt bearbeitete Feld ist gemessen, das andere zeigt den umgerechneten Wert („≈“) und
//    bleibt eingebbar – wer es überschreibt, misst in dieser Einheit.
//  - Beim Öffnen wird nichts neu gerechnet: gespeicherter Messwert und Einheit, das andere Feld
//    zeigt den gespeicherten (sonst den berechneten) Wert; die versteckten Felder tragen den
//    gespeicherten Messwert, Speichern ohne Änderung ergibt dieselben Werte.
//  - Überschreibt man einen ≈-Wert und ändert sich dadurch die rechnerische Stufe, wird das
//    angezeigt (16,99 °KMW ≈ 83,5 °Oe → gemessene 83,5 °Oe = 17,00 °KMW: Qualitätswein → Kabinett).
//  - Stufe nur aus ausMessung().kmw bzw. dem gespeicherten °KMW (Rechenregel 5).

import {
  ausMessung, brixVon, formatBrix, formatKmw, formatOechsle, imGrenzbereich, mindestOechsle, parseEingabe, runden,
  BRIX_STELLEN, MOSTGEWICHT_EINHEITEN, OECHSLE_STELLEN,
  type Mostgewicht, type MostgewichtEinheit,
} from './mostgewicht'
import { mostgewichtAusGespeichert, type GespeichertesMostgewicht } from './mostgewichtFormular'
import { kmwZuQualitaet } from '../weinqualitaet'

/** Mindest-°KMW der Stufen (§§ 9–11 WeinG) wie kmwZuQualitaet() in lib/weinqualitaet.ts:
 *  Landwein, Qualitätswein, Kabinett, Spätlese, Auslese, Beerenauslese, Trockenbeerenauslese.
 *  (Nach KAN-81 aus MINDEST_KMW übernehmen.) */
export const STUFEN_SCHWELLEN_KMW: readonly number[] = [14, 15, 17, 19, 21, 25, 30]

/** Prädikatswein (§ 11 WeinG) ab Spätlese – dort zählt die Bestätigung der Mostwäger */
export const PRAEDIKATSWEIN_AB_KMW = 19

/** Bereich der BKI-Anreicherungstabelle, Anlage Ia (°KMW ↔ °Oe): 11,5–22,0 °KMW. Schwellen darin
 *  (Landwein 14, Qualitätswein 15, Kabinett 17, Spätlese 19, Auslese 21) stehen in der Tabelle,
 *  25 und 30 °KMW (Beerenauslese, Trockenbeerenauslese) nicht – dort nur die Formel. */
export const BKI_TABELLE_KMW: Readonly<{ von: number; bis: number }> = { von: 11.5, bis: 22 }

export interface EingabeZustand {
  /** Text je Feld, wie angezeigt */
  text: Record<MostgewichtEinheit, string>
  /** Einheit des zuletzt bearbeiteten Felds = gemessen (ohne Wert: die bevorzugte) */
  gemessen: MostgewichtEinheit
  /** Aktuelles Mostgewicht – null bei leerer oder ungültiger Eingabe */
  wert: Mostgewicht | null
  /** Fehlertext zur Eingabe im gemessenen Feld */
  fehler: string | null
  /** Mostgewicht, bevor ein ≈-Wert überschrieben wurde (Vergleich für den Stufenwechsel) */
  vorher: Mostgewicht | null
  /** Seit dem Öffnen bearbeitet? */
  bearbeitet: boolean
}

/** Reihenfolge der Eingabefelder: bevorzugte Einheit zuerst, dann °KMW, °Oe, °Bx (KAN-488: drei Felder) */
export function feldReihenfolge(bevorzugt: MostgewichtEinheit): MostgewichtEinheit[] {
  return [bevorzugt, ...MOSTGEWICHT_EINHEITEN.filter(e => e !== bevorzugt)]
}

/** Zahl im Eingabefeld eines Messwerts: ganzzahlig ohne „,0“, sonst mit `stellen` Stellen */
function messText(wert: number, stellen: number): string {
  const r = runden(wert, stellen)
  return Number.isInteger(r) ? String(r) : r.toFixed(stellen).replace('.', ',')
}

/**
 * Text eines Felds: der Messwert wie gespeichert („17,4“ °KMW, „84“ bzw. „83,5“ °Oe), der
 * umgerechnete mit seiner vollen Genauigkeit („17,09“ °KMW, „84,0“ °Oe). Brix ebenso: gemessen „20“ bzw.
 * „20,5“, umgerechnet „20,0“.
 */
export function feldText(einheit: MostgewichtEinheit, m: Mostgewicht | null): string {
  if (!m) return ''
  if (einheit === 'kmw') return formatKmw(m.kmw, 2)
  if (einheit === 'brix') return m.einheit === 'brix' ? messText(brixVon(m), BRIX_STELLEN) : formatBrix(brixVon(m))
  // °Oe gemessen: ganzzahlig ohne „,0“ (Entscheidung 9)
  return m.einheit === 'oechsle' ? messText(m.oechsle, OECHSLE_STELLEN) : formatOechsle(m.oechsle)
}

/** Startzustand aus den gespeicherten Werten – ohne Neuberechnung (siehe Dateikopf) */
export function eingabeStart(
  gespeichert: GespeichertesMostgewicht | null | undefined,
  bevorzugt: MostgewichtEinheit,
): EingabeZustand {
  const m = mostgewichtAusGespeichert(gespeichert)
  return {
    text: { kmw: feldText('kmw', m), oechsle: feldText('oechsle', m), brix: feldText('brix', m) },
    gemessen: m ? m.einheit : bevorzugt,
    wert: m,
    fehler: null,
    vorher: null,
    bearbeitet: false,
  }
}

/**
 * Eingabe `text` im Feld `einheit`: dieses Feld ist ab jetzt gemessen, die anderen werden aus
 * ausMessung() neu gefüllt (leer bei leerer oder ungültiger Eingabe – Leeren = gelöscht). War das
 * Feld bisher der ≈-Wert, merkt sich `vorher` das bisherige Mostgewicht für den Stufenwechsel.
 */
export function eingabeAendern(z: EingabeZustand, einheit: MostgewichtEinheit, text: string): EingabeZustand {
  const p = parseEingabe(text, einheit)
  const wert = p.ok && p.wert != null ? ausMessung(p.wert, einheit) : null
  return {
    text: {
      kmw: einheit === 'kmw' ? text : feldText('kmw', wert),
      oechsle: einheit === 'oechsle' ? text : feldText('oechsle', wert),
      brix: einheit === 'brix' ? text : feldText('brix', wert),
    },
    gemessen: einheit,
    wert,
    fehler: p.ok ? null : p.fehler,
    vorher: einheit === z.gemessen ? z.vorher : z.wert,
    bearbeitet: true,
  }
}

/** Qualitätsstufe (Code aus lib/weinqualitaet) zum aktuellen Mostgewicht – nur aus °KMW */
export function eingabeStufe(z: EingabeZustand): string | null {
  return z.wert ? kmwZuQualitaet(z.wert.kmw) : null
}

/**
 * Stufenwechsel durch das Überschreiben eines ≈-Werts: rechnerische Stufe vorher (Messung in der
 * anderen Einheit) und jetzt, wenn sie sich unterscheiden – sonst null.
 */
export function stufenwechsel(z: EingabeZustand): { von: string; nach: string; vorher: Mostgewicht } | null {
  if (!z.vorher || !z.wert || z.vorher.einheit === z.wert.einheit) return null
  const von = kmwZuQualitaet(z.vorher.kmw)
  const nach = kmwZuQualitaet(z.wert.kmw)
  return von === nach ? null : { von, nach, vorher: z.vorher }
}

export interface Grenzfall {
  /** Mindest-°KMW der nächstgelegenen Stufe */
  schwelleKmw: number
  /** Kleinster °Oe-Messwert (0,1-Raster, Variante B) für diese Stufe – wie die BKI-Tabelle; bei den
   *  ganzzahligen Stufenschwellen zugleich der °Oe-Wert, gegen den der Grenzfall misst */
  schwelleOechsle: number
  /** Stufe ab dieser Schwelle (Code aus lib/weinqualitaet) */
  stufe: string
  /** Prädikatswein: die Bestätigung der Mostwäger zählt (§ 11 Abs. 2, § 12 Abs. 6 WeinG) */
  praedikatswein: boolean
  /** Steht die Schwelle in der BKI-Anreicherungstabelle (11,5–22,0 °KMW)? Sonst nur Formel-Hinweis */
  bkiTabelle: boolean
}

/**
 * Liegt das Mostgewicht höchstens ±0,5 °Oe (GRENZ_BAND_OECHSLE, einschließlich) an einer
 * Stufenschwelle? Verglichen in °Oe – gemessen, sonst aus °KMW gerechnet – gegen den °Oe-Wert der
 * Schwelle (KAN-134, Jörgen 26.09.2026; vorher ±0,2 °KMW): 83,0–84,0 °Oe und 16,9 °KMW → Kabinett,
 * 16,8 °KMW (82,5 °Oe) nicht mehr. Siehe imGrenzbereich() in lib/wein/mostgewicht.ts.
 */
export function grenzfall(m: Mostgewicht | null | undefined): Grenzfall | null {
  if (!m) return null
  const s = imGrenzbereich(m, STUFEN_SCHWELLEN_KMW)
  if (s == null) return null
  return {
    schwelleKmw: s,
    schwelleOechsle: mindestOechsle(s, 1),
    stufe: kmwZuQualitaet(s),
    praedikatswein: s >= PRAEDIKATSWEIN_AB_KMW,
    bkiTabelle: s >= BKI_TABELLE_KMW.von && s <= BKI_TABELLE_KMW.bis,
  }
}

/**
 * Mostgewicht einer Zeile, deren Eingabe aus- und wieder eingeblendet wird – Sammelerfassung der
 * Lese je Grundstück: die Zeile verschwindet beim Zuklappen der Ried (Review 26.09.2026 III).
 *  - `zustand`: aktueller Eingabezustand (null = noch nichts eingegeben) – Startzustand beim
 *    Wiedereinblenden (MostgewichtEingabe, Prop `anfangsZustand`): ein gültiger Wert steht wieder
 *    da, ein ungültiger Text samt Fehler ebenso, statt still zu verschwinden;
 *  - `wert`: zuletzt gültiger Wert (null = leer bzw. gelöscht) – bleibt bei ungültiger Eingabe stehen;
 *  - `fehler`: Fehler der aktuellen Eingabe; verschwindet, sobald sie wieder gültig ist (das
 *    Absenden prüft ihn, auch wenn die Zeile gerade zugeklappt ist).
 */
export interface ZeilenMostgewicht {
  zustand: EingabeZustand | null
  wert: Mostgewicht | null
  fehler: string | null
}

export const ZEILE_OHNE_MOSTGEWICHT: ZeilenMostgewicht = { zustand: null, wert: null, fehler: null }

/** Neuer Eingabezustand einer Zeile (onChange der Komponente) → Zeilenwerte (siehe ZeilenMostgewicht) */
export function zeileMostgewichtAendern(zeile: ZeilenMostgewicht, z: EingabeZustand): ZeilenMostgewicht {
  return z.fehler
    ? { zustand: z, wert: zeile.wert, fehler: z.fehler }
    : { zustand: z, wert: z.wert, fehler: null }
}

/**
 * Werte der versteckten Felder: `wert` = Messwert wie eingegeben (die Action rechnet selbst),
 * `einheit` = gemessene Einheit, `kmw` = °KMW für das alte Feld (Punkt als Dezimaltrennzeichen;
 * leer, wenn nichts oder Ungültiges eingegeben ist).
 */
export function versteckteWerte(z: EingabeZustand): { wert: string; einheit: MostgewichtEinheit; kmw: string } {
  return {
    wert: z.text[z.gemessen].trim(),
    einheit: z.gemessen,
    kmw: z.wert ? String(z.wert.kmw) : '',
  }
}
