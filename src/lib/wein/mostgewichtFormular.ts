// Mostgewicht zwischen Formular, Server Action und Datenbank – KAN-128 Teil A, S4 (26.09.2026)
//
// Isomorph und ohne '@/'-Importe (node:test: scripts/tests/mostgewicht-eingabe.test.mjs), also auch
// in Server Actions verwendbar. Die Eingabe-Komponente (src/components/wein/MostgewichtEingabe.tsx)
// schickt je Mostgewicht drei versteckte Felder:
//   <name>_wert     Messwert wie eingegeben („83,5“; leer = gelöscht)
//   <name>_einheit  gemessene Einheit ('kmw' | 'oechsle' | 'brix')
//   <altesFeld>     übergangsweise der °KMW-Wert für noch nicht umgestellte Actions
//                   (klosterneuburger, kmw_grad, kmw)
// Die Action rechnet selbst (kein Client-Wert zählt): mostgewichtAusFormular() → ausMessung(), dann
// mostgewichtSpalten() – beide Werte konsistent und die Einheit, damit das Ergebnis auch ohne den
// Abgleich-Trigger der Migration A stimmt (Rechenregeln 1–4). Kommen Messwert und Einheit als JSON
// (Sammelerfassung je Grundstück, Verkaufsformular, Assistent – S5), gilt dasselbe über
// mostgewichtAusWert(); messwertText() liefert den Messwert dafür.
//
// Brix (KAN-488): gemessen in Brix heißt Einheit 'brix' mit °Oe = 4,25 × Brix und °KMW daraus. Geschrieben werden
// weiter nur °KMW, °Oe und die Einheit – die Brix-Spalte füllt der Abgleich-Trigger aus dem °Oe (der Messwert lässt
// sich daraus exakt zurückrechnen). Beim Lesen genügen deshalb dieselben drei Spalten; `brix` ist optional.

import {
  abrunden, ausBrix, ausMessung, brixAusOechsle, brixVon, istMostgewichtEinheit, kmwAusOechsle, oechsleAusKmw, parseEingabe, runden,
  KMW_STELLEN, OECHSLE_STELLEN,
  type Mostgewicht, type MostgewichtEinheit,
} from './mostgewicht'

/** Gespeicherte Werte einer Zeile (Zahlen oder numerische Texte aus der Datenbank) */
export interface GespeichertesMostgewicht {
  kmw?: number | string | null
  oechsle?: number | string | null
  einheit?: string | null
  /** Brix-Messwert (nur bei Einheit 'brix'); fehlt er, wird er aus °Oe zurückgerechnet */
  brix?: number | string | null
}

function zahl(x: unknown): number | null {
  if (x == null) return null
  if (typeof x === 'string' && x.trim() === '') return null
  const n = typeof x === 'number' ? x : typeof x === 'string' ? Number(x.trim()) : NaN
  return Number.isFinite(n) ? n : null
}

/**
 * Gespeicherte Werte → Mostgewicht, OHNE neu zu rechnen (Öffnen eines Formulars, Anzeige): beide
 * Werte wie gespeichert, nur ein fehlender wird aus dem Messwert berechnet. Einheit wie gespeichert;
 * ohne (Zeilen vor der Migration A) 'kmw', bei nur °Oe 'oechsle'. Wie der Trigger: eine Einheit,
 * deren Wert fehlt, fällt auf die andere zurück. Weder °KMW noch °Oe → null.
 */
export function mostgewichtAusGespeichert(g: GespeichertesMostgewicht | null | undefined): Mostgewicht | null {
  const k = zahl(g?.kmw)
  const o = zahl(g?.oechsle)
  if (k == null && o == null && !(g?.einheit === 'brix' && zahl(g?.brix) != null)) return null
  const gespeichert = g?.einheit
  if (gespeichert === 'brix') {
    // KAN-488: Messwert aus der Brix-Spalte, sonst exakt aus °Oe; außerhalb des Bereichs wie eine °Oe-/°KMW-Zeile
    try {
      const b = zahl(g?.brix) ?? (o != null ? brixAusOechsle(o) : null)
      const r = ausBrix(b)
      if (r) return { kmw: k ?? r.kmw, oechsle: o ?? r.oechsle, einheit: 'brix', brix: r.brix }
    } catch { /* weiter unten als °Oe bzw. °KMW */ }
    if (k == null && o == null) return null
  }
  let einheit: MostgewichtEinheit = gespeichert === 'kmw' || gespeichert === 'oechsle' ? gespeichert : (k == null ? 'oechsle' : 'kmw')
  if (einheit === 'oechsle' && o == null) einheit = 'kmw'
  if (einheit === 'kmw' && k == null) einheit = 'oechsle'
  if (k != null && o != null) return { kmw: k, oechsle: o, einheit }
  let berechnet: Mostgewicht | null = null
  try {
    berechnet = ausMessung(k ?? o, einheit)
  } catch {
    // außerhalb des Eingabebereichs (Altbestand): trotzdem nach der Formel zeigen statt nichts
  }
  if (k != null) return { kmw: k, oechsle: berechnet?.oechsle ?? runden(oechsleAusKmw(k), OECHSLE_STELLEN), einheit }
  const oe = o as number
  return { kmw: berechnet?.kmw ?? abrunden(kmwAusOechsle(oe), KMW_STELLEN), oechsle: oe, einheit }
}

export type MostgewichtWertErgebnis =
  /** wert null = leer bzw. gelöscht (beide Spalten NULL) */
  | { ok: true; wert: Mostgewicht | null }
  | { ok: false; fehler: string }

/**
 * Ein Messwert (Text wie eingegeben – „83,5“ – oder Zahl) in der angegebenen Einheit → beide Werte,
 * serverseitig gerechnet (parseEingabe, dann ausMessung nach Variante B). Für Eingaben, die nicht
 * als Formularfelder kommen: Positionen als JSON (Sammelerfassung der Lese je Grundstück,
 * Verkaufsformular) und das Assistent-Tool. Leer, null oder undefined = kein Mostgewicht.
 * `bezeichnung` stellt Fehlern z. B. die Grundstücksnummer voran.
 */
export function mostgewichtAusWert(roh: unknown, einheit: unknown, bezeichnung?: string): MostgewichtWertErgebnis {
  const fehler = (text: string): MostgewichtWertErgebnis => ({ ok: false, fehler: bezeichnung ? `${bezeichnung}: ${text}` : text })
  if (roh == null) return { ok: true, wert: null }
  let text: string
  if (typeof roh === 'number') {
    if (!Number.isFinite(roh)) return fehler('Das Mostgewicht ist keine gültige Zahl.')
    text = String(roh)
  } else if (typeof roh === 'string') {
    text = roh
  } else {
    return fehler('Das Mostgewicht ist keine gültige Eingabe.')
  }
  if (text.trim() === '') return { ok: true, wert: null }
  if (!istMostgewichtEinheit(einheit)) return fehler('Bitte gib an, ob das Mostgewicht in °KMW, °Oe oder °Bx gemessen wurde.')
  const p = parseEingabe(text, einheit)
  if (!p.ok) return fehler(p.fehler)
  return { ok: true, wert: ausMessung(p.wert, einheit) }
}

/** Messwert eines Mostgewichts als Text mit Punkt („17.4“, „83.5“, Brix „20.5“) für versteckte Felder und JSON –
 *  mostgewichtAusWert() liest ihn wieder ein (gleiche Stellen, nichts neu gerundet). */
export function messwertText(m: Mostgewicht | null | undefined): string {
  if (!m) return ''
  if (m.einheit === 'brix') return String(brixVon(m))
  return String(m.einheit === 'oechsle' ? m.oechsle : m.kmw)
}

export type MostgewichtFormularErgebnis =
  /** wert null = leer bzw. gelöscht (beide Spalten NULL); uebermittelt false = Feld nicht im
   *  Formular (Spalten unverändert lassen) */
  | { ok: true; wert: Mostgewicht | null; uebermittelt: boolean }
  | { ok: false; fehler: string }

/**
 * Liest ein Mostgewicht der Eingabe-Komponente aus dem Formular (`<name>_wert`, `<name>_einheit`)
 * und rechnet beide Werte serverseitig (ausMessung, Variante B). Fehlt `<name>_wert`, aber das
 * alte Feld (`altesFeld`, z. B. 'klosterneuburger') ist da, gilt dessen Wert als °KMW-Messung
 * (Formulare, die noch nicht umgestellt sind). `bezeichnung` stellt Fehlern z. B. die
 * Grundstücksnummer voran. Stufen nur aus `wert.kmw` ableiten (Rechenregel 5).
 */
export function mostgewichtAusFormular(
  fd: FormData,
  name: string,
  optionen: { altesFeld?: string; bezeichnung?: string } = {},
): MostgewichtFormularErgebnis {
  let roh = fd.get(`${name}_wert`)
  let einheit: unknown = fd.get(`${name}_einheit`)
  if (roh === null) {
    if (!optionen.altesFeld || !fd.has(optionen.altesFeld)) return { ok: true, wert: null, uebermittelt: false }
    roh = fd.get(optionen.altesFeld)
    einheit = 'kmw'
  }
  if (typeof roh !== 'string') {
    const text = 'Das Mostgewicht ist keine gültige Eingabe.'
    return { ok: false, fehler: optionen.bezeichnung ? `${optionen.bezeichnung}: ${text}` : text }
  }
  const e = mostgewichtAusWert(roh, einheit, optionen.bezeichnung)
  return e.ok ? { ok: true, wert: e.wert, uebermittelt: true } : e
}

/**
 * Spaltenwerte zum Schreiben: °KMW-Spalte (`kmwSpalte`: klosterneuburger, kmw_grad, kmw), `oechsle`
 * und `mostgewicht_einheit`. Beide Werte immer gemeinsam – Löschen setzt beide auf NULL (Einheit
 * 'kmw', die Spalte ist NOT NULL); nur `oechsle = NULL` rechnete der Trigger aus dem alten °KMW
 * zurück (Rechenregel 4). Einheit 'brix' (KAN-488): die Brix-Spalte wird nicht geschrieben – der Trigger rechnet
 * sie aus dem °Oe (INSERT, Einheitenwechsel und geändertes °Oe), bei 'kmw'/'oechsle' leert er sie.
 */
export function mostgewichtSpalten<K extends string>(
  m: Mostgewicht | null,
  kmwSpalte: K,
): Record<K, number | null> & { oechsle: number | null; mostgewicht_einheit: MostgewichtEinheit } {
  return {
    [kmwSpalte]: m ? m.kmw : null,
    oechsle: m ? m.oechsle : null,
    mostgewicht_einheit: m ? m.einheit : 'kmw',
  } as Record<K, number | null> & { oechsle: number | null; mostgewicht_einheit: MostgewichtEinheit }
}
