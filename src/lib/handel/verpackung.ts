// KAN-492 (11.12.2026): Verpackung der Flasche je Packstoff an der Füllung – Grundlage für die exportierten
// Verpackungsmengen (ARA): Glas, Verschluss (Material + Gewicht) und Etikett in Gramm, alle optional. Der Karton kommt
// aus den Betriebseinstellungen (Gewicht des 6er- bzw. 12er-Kartons). Das Leergewicht der Flasche (KAN-414,
// lib/handel/leergewicht.ts) bleibt die Grundlage des Bruttogewichts und ist die Obergrenze der Summe.
// Dieselben Grenzen wie in der Datenbank (CHECKs an fuellungen, RPC s112_fuellung_aendern).
// Isomorph, ohne '@/'-Importe (node:test).

// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { rund } from '../zahl/runden.ts'
// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { dezimal } from '../format.ts'

export const VERSCHLUSS_MATERIALIEN = ['kork', 'aluminium', 'kunststoff', 'glas'] as const
export type VerschlussMaterial = typeof VERSCHLUSS_MATERIALIEN[number]

export const VERSCHLUSS_NAME: Record<VerschlussMaterial, string> = {
  kork: 'Naturkork / Presskork',
  aluminium: 'Schraubverschluss (Aluminium)',
  kunststoff: 'Kunststoffstopfen',
  glas: 'Glasstopfen',
}

export const GLAS_MAX_G = 5000
export const VERSCHLUSS_MAX_G = 500
export const ETIKETT_MAX_G = 500
export const KARTON_MAX_G = 5000

/** Die vier Spalten der Füllung (null = nicht erfasst) */
export type VerpackungWerte = {
  glas_g: number | null
  verschluss_material: VerschlussMaterial | null
  verschluss_g: number | null
  etikett_g: number | null
}

export const VERPACKUNG_SPALTEN = ['glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g'] as const

export function istVerschlussMaterial(v: unknown): v is VerschlussMaterial {
  return typeof v === 'string' && (VERSCHLUSS_MATERIALIEN as readonly string[]).includes(v)
}

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim())

/** Gramm-Eingabe („12,5“ oder „12.5“) → Zahl, null = leer, NaN = keine Zahl */
function gramm(v: unknown): number | null {
  const t = dezimal(text(v))
  if (!t) return null
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN
}

function bereichFehler(wert: number | null, name: string, max: number, maxText: string): string | null {
  if (wert === null) return null
  if (Number.isNaN(wert)) return `${name}: keine gültige Zahl (Angabe in Gramm).`
  if (!(wert > 0) || wert > max) return `${name} muss über 0 und höchstens ${maxText} g sein (oder leer bleiben).`
  return null
}

/**
 * Liest und prüft die Verpackungsangaben eines Formulars. `leergewichtG` ist das Leergewicht, das nach dem Speichern
 * gilt (null = keines erfasst) – die Summe aus Glas, Verschluss und Etikett darf es nicht übersteigen.
 */
export function verpackungLesen(
  roh: { glas_g?: unknown; verschluss_material?: unknown; verschluss_g?: unknown; etikett_g?: unknown },
  leergewichtG: number | null,
): { werte: VerpackungWerte; fehler: null } | { werte: null; fehler: string } {
  const glas = gramm(roh.glas_g)
  const verschluss = gramm(roh.verschluss_g)
  const etikett = gramm(roh.etikett_g)
  const materialText = text(roh.verschluss_material)
  const fehler =
    bereichFehler(glas, 'Das Glasgewicht der Flasche', GLAS_MAX_G, '5.000')
    ?? bereichFehler(verschluss, 'Das Gewicht des Verschlusses', VERSCHLUSS_MAX_G, '500')
    ?? bereichFehler(etikett, 'Das Gewicht der Etiketten', ETIKETT_MAX_G, '500')
    ?? (materialText && !istVerschlussMaterial(materialText) ? 'Bitte ein gültiges Material für den Verschluss wählen.' : null)
    ?? ((materialText === '') !== (verschluss === null) ? 'Beim Verschluss bitte Material und Gewicht gemeinsam angeben (oder beides leer lassen).' : null)
  if (fehler) return { werte: null, fehler }
  const summe = (glas ?? 0) + (verschluss ?? 0) + (etikett ?? 0)
  if (leergewichtG !== null && Number.isFinite(leergewichtG) && summe > leergewichtG) {
    return { werte: null, fehler: `Glas, Verschluss und Etikett wiegen zusammen ${grammText(summe)} g – mehr als das Leergewicht der Flasche (${grammText(leergewichtG)} g).` }
  }
  return {
    werte: { glas_g: glas, verschluss_material: materialText ? (materialText as VerschlussMaterial) : null, verschluss_g: verschluss, etikett_g: etikett },
    fehler: null,
  }
}

/** Vorschlag für das Glasgewicht: Leergewicht − Verschluss − Etikett (die Kapsel bleibt dabei im Glas, daher nur ein
 *  Vorschlag). null, wenn das Leergewicht fehlt oder nichts übrig bleibt. */
export function glasVorschlag(leergewichtG: unknown, verschlussG: unknown, etikettG: unknown): number | null {
  const leer = gramm(leergewichtG)
  if (leer === null || Number.isNaN(leer) || !(leer > 0)) return null
  const v = gramm(verschlussG)
  const e = gramm(etikettG)
  if (Number.isNaN(v) || Number.isNaN(e)) return null
  const glas = rund(leer - (v ?? 0) - (e ?? 0), 1)
  return glas > 0 ? glas : null
}

/** Gramm für Meldungen und Eingabefelder: deutsches Komma, höchstens eine Stelle, ohne „,0“ */
export function grammText(g: number): string {
  return String(rund(g, 1)).replace('.', ',')
}

/** Gewicht eines Kartons (Betriebseinstellungen): Eingabe → Zahl bzw. Fehler; leer = null */
export function kartonGewichtLesen(roh: unknown, name: string): { wert: number | null; fehler: null } | { wert: null; fehler: string } {
  const g = gramm(roh)
  const fehler = bereichFehler(g, name, KARTON_MAX_G, '5.000')
  return fehler ? { wert: null, fehler } : { wert: g, fehler: null }
}

export const ARA_LIZENZEN = ['eigen', 'lieferant'] as const
export type AraLizenz = typeof ARA_LIZENZEN[number]
export const ARA_LIZENZ_NAME: Record<AraLizenz, string> = {
  eigen: 'Eigene ARA-Lizenz (der Betrieb meldet selbst)',
  lieferant: 'Über den Lieferanten (Flaschen/Kartons sind vorlizenziert)',
}
export function istAraLizenz(v: unknown): v is AraLizenz {
  return typeof v === 'string' && (ARA_LIZENZEN as readonly string[]).includes(v)
}
