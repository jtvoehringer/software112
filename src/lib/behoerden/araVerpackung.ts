// ── Meldung „ara-verpackung“ (KAN-492 Teil 3, 11.12.2026) ────────────────────────────────────────────────────────────
//
// ARA – exportierte Verpackungsmengen: je Exportauftrag eines Zeitraums die kg je Packstoff samt Nachweis, als Beilage
// zur Rückverrechnung der Lizenzentgelte (eigene ARA-Lizenz: in der eigenen Meldung; sonst über den Lieferanten der
// Flaschen und Kartons – Antworten Hannes 11.12.2026). Eine Ladefunktion für Druckseite (/weinexport/ara-verpackung)
// und CSV (/meldungen/ara-verpackung/csv).
//
// Gezählt wird ein Auftrag, wenn er für die Meldung zählt (araStand: ab „Versendet“, mit Ausfuhr- bzw.
// Gelangensnachweis, EU oder Drittland, nicht storniert) und sein Versanddatum (ersatzweise Lieferdatum, dann
// Auftragsdatum) im Zeitraum liegt. Mengen ohne Schätzwert (lib/export/verpackung.ts): eine offene Angabe bleibt leer
// und steht als Hinweis da. Der Richtwert in € folgt dem ARA-Tarif des Jahres des Versands (lib/export/araTarife.ts) –
// den Betrag bestimmt die ARA.

import { STELLEN, runden, type CsvSpalte } from '@/lib/csv'
import { alle, inBloecken } from '@/lib/supabase/alle'
import { AktionsFehler, dbFehlerText } from '@/lib/fehler'
import { lieferfall } from '@/lib/export/grunddaten'
import { landAnzeige } from '@/lib/katalog/laender'
import { EXPORT_STATUS_NAME, istExportStatus } from '@/lib/export/workflow'
import { PACKSTOFFE, PACKSTOFF_STELLEN, araStand, sendungsVerpackung, type KartonGewichte, type Mengen, type Packstoff } from '@/lib/export/verpackung'
import { araRichtwert } from '@/lib/export/araTarife'
import { istAraLizenz, type AraLizenz } from '@/lib/handel/verpackung'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>

export type AraParameter = { von: string; bis: string; nurOffen: boolean }

export type AraZeile = {
  id: string
  referenz: string | null
  /** Versanddatum, ersatzweise Lieferdatum bzw. Auftragsdatum */
  datum: string
  kunde: string | null
  land: string | null
  landName: string | null
  gebiet: 'eu' | 'drittland'
  status: string
  flaschen: number
  kartons: number
  kg: Mengen
  gesamtKg: number | null
  richtwertEur: number | null
  nachweise: number
  mrn: string | null
  gemeldetAm: string | null
  vollstaendig: boolean
}

const kgSpalte = (kopf: string, stoff: Packstoff): CsvSpalte<AraZeile> => ({ kopf, typ: 'dezimal', stellen: PACKSTOFF_STELLEN, wert: z => z.kg[stoff] })

export const SPALTEN_ARA_VERPACKUNG: CsvSpalte<AraZeile>[] = [
  { kopf: 'Exportauftrag', typ: 'code', wert: z => z.referenz },
  { kopf: 'Versanddatum', typ: 'datum', wert: z => z.datum },
  { kopf: 'Kunde', typ: 'text', wert: z => z.kunde },
  { kopf: 'Bestimmungsland', typ: 'code', wert: z => z.land },
  { kopf: 'Gebiet', typ: 'text', wert: z => (z.gebiet === 'eu' ? 'EU' : 'Drittland') },
  { kopf: 'Status', typ: 'text', wert: z => z.status },
  { kopf: 'Flaschen', typ: 'ganzzahl', stellen: STELLEN.ganzzahl, wert: z => z.flaschen },
  { kopf: 'Kartons', typ: 'ganzzahl', stellen: STELLEN.ganzzahl, wert: z => z.kartons },
  kgSpalte('Glas (kg)', 'glas'),
  kgSpalte('Karton (kg)', 'karton'),
  kgSpalte('Kork (kg)', 'kork'),
  kgSpalte('Aluminium (kg)', 'aluminium'),
  kgSpalte('Kunststoff (kg)', 'kunststoff'),
  kgSpalte('Papier Etiketten (kg)', 'etikett'),
  { kopf: 'Verpackung gesamt (kg)', typ: 'dezimal', stellen: PACKSTOFF_STELLEN, wert: z => z.gesamtKg },
  { kopf: 'Richtwert nach ARA-Tarif (€)', typ: 'betrag', stellen: STELLEN.betrag, wert: z => z.richtwertEur },
  { kopf: 'Anzahl Nachweise', typ: 'ganzzahl', stellen: STELLEN.ganzzahl, wert: z => z.nachweise },
  { kopf: 'MRN der Ausfuhranmeldung', typ: 'code', wert: z => z.mrn },
  { kopf: 'Gemeldet am', typ: 'datum', wert: z => z.gemeldetAm },
  { kopf: 'Mengen vollständig', typ: 'janein', wert: z => z.vollstaendig },
]

const text = (v: unknown): string | null => {
  const t = v === null || v === undefined ? '' : String(v).trim()
  return t || null
}

/** Datum, nach dem ein Auftrag dem Zeitraum zugeordnet wird */
export function araDatum(a: R): string | null {
  for (const d of [a.versanddatum, a.lieferdatum, a.datum]) if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10)
  return null
}

function kundeName(a: R): string | null {
  return text(a.firmen?.name) ?? text([a.kontakte?.vorname, a.kontakte?.nachname].filter(Boolean).join(' '))
}

export type AraSummen = { kg: Mengen; gesamtKg: number | null; richtwertEur: number | null; flaschen: number; kartons: number }

/** Summen der Liste aus den gerundeten Zeilenwerten; ein Packstoff ist offen, sobald er in einer Zeile offen ist */
export function araSummen(zeilen: readonly AraZeile[]): AraSummen {
  const kg = {} as Mengen
  for (const s of PACKSTOFFE) kg[s] = zeilen.some(z => z.kg[s] === null) ? null : runden(zeilen.reduce((a, z) => a + (z.kg[s] ?? 0), 0), PACKSTOFF_STELLEN)
  const offen = zeilen.length === 0 || zeilen.some(z => z.gesamtKg === null)
  return {
    kg,
    gesamtKg: offen ? null : runden(zeilen.reduce((a, z) => a + (z.gesamtKg ?? 0), 0), PACKSTOFF_STELLEN),
    richtwertEur: zeilen.length === 0 || zeilen.some(z => z.richtwertEur === null) ? null : runden(zeilen.reduce((a, z) => a + (z.richtwertEur ?? 0), 0), STELLEN.betrag),
    flaschen: zeilen.reduce((a, z) => a + z.flaschen, 0),
    kartons: zeilen.reduce((a, z) => a + z.kartons, 0),
  }
}

/**
 * Zeilen der Liste aus den geladenen Daten (ohne Datenbank – für Tests). `positionen` und `nachweise` je Auftrags-ID.
 */
export function araZeilen(
  auftraege: readonly R[], positionen: ReadonlyMap<string, readonly R[]>, nachweise: ReadonlyMap<string, number>,
  karton: KartonGewichte, p: AraParameter, warnungen: string[],
): AraZeile[] {
  const zeilen: AraZeile[] = []
  const ohneNachweis: string[] = []
  const unvollstaendig: string[] = []
  for (const a of auftraege) {
    if (a.aktiv === false) continue
    const id = String(a.id)
    const datum = araDatum(a)
    if (!datum || datum < p.von || datum > p.bis) continue
    const gebiet = lieferfall(a).gebiet
    const anzahl = nachweise.get(id) ?? 0
    const stand = araStand({ status: a.status, storniert_am: a.storniert_am, gebiet, nachweise: anzahl })
    const name = text(a.referenz) ?? id.slice(0, 8)
    if (!stand.zaehlt) {
      // versendete Exporte ohne Nachweis sind der Fall, den man nachholen kann – die übrigen (Entwurf, Inland, storniert) nicht
      if (!a.storniert_am && (gebiet === 'eu' || gebiet === 'drittland') && (a.status === 'versendet' || a.status === 'abgeschlossen')) ohneNachweis.push(name)
      continue
    }
    if (p.nurOffen && a.ara_gemeldet_am) continue
    const v = sendungsVerpackung((positionen.get(id) ?? []).map(x => ({ menge: x.menge, einheit: x.einheit, flaschen_je_karton: x.flaschen_je_karton, fuellung: x.fuellungen ?? null })), karton)
    if (!v.vollstaendig) unvollstaendig.push(name)
    zeilen.push({
      id, referenz: text(a.referenz), datum, kunde: kundeName(a),
      land: text(a.destination_land)?.toUpperCase() ?? null, landName: text(landAnzeige(a.destination_land)),
      gebiet: gebiet as 'eu' | 'drittland',
      status: istExportStatus(a.status) ? EXPORT_STATUS_NAME[a.status] : String(a.status ?? ''),
      flaschen: v.flaschen, kartons: v.kartons, kg: v.kg, gesamtKg: v.gesamtKg,
      richtwertEur: araRichtwert(v.kg, Number(datum.slice(0, 4))),
      nachweise: anzahl, mrn: text(a.ausfuhr_mrn), gemeldetAm: text(a.ara_gemeldet_am), vollstaendig: v.vollstaendig,
    })
  }
  zeilen.sort((x, y) => x.datum.localeCompare(y.datum) || (x.referenz ?? '').localeCompare(y.referenz ?? '') || x.id.localeCompare(y.id))
  if (unvollstaendig.length > 0) warnungen.push(`Mengen unvollständig bei ${unvollstaendig.join(', ')} – an den Füllungen fehlen Verpackungsangaben bzw. das Kartongewicht. Offene Werte bleiben leer, es gibt keinen Schätzwert.`)
  if (ohneNachweis.length > 0) warnungen.push(`Nicht enthalten, weil der Ausfuhr- bzw. Gelangensnachweis fehlt: ${ohneNachweis.join(', ')}.`)
  return zeilen
}

export type AraErgebnis = { zeilen: AraZeile[]; warnungen: string[]; summen: AraSummen; lizenz: AraLizenz | null }

/** Liste der exportierten Verpackungsmengen eines Zeitraums */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function ladeAraVerpackung(supabase: any, tenantId: string, p: AraParameter): Promise<AraErgebnis> {
  const [auftragRes, nachweisRes, cfgRes] = await Promise.all([
    alle<R>(supabase.from('exportauftraege')
      .select('id, referenz, datum, lieferdatum, versanddatum, status, aktiv, storniert_am, destination_land, kunde_uid, ausfuhr_mrn, ara_gemeldet_am, kontakte(vorname, nachname), firmen(name)')
      .eq('tenant_id', tenantId).is('storniert_am', null).in('status', ['versendet', 'abgeschlossen'])
      .order('id')),
    alle<R>(supabase.from('export_nachweise')
      .select('id, exportauftrag_id')
      .eq('tenant_id', tenantId)
      .order('id')),
    supabase.from('tenant_einstellungen')
      .select('ara_lizenz, karton_6_g, karton_12_g')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
  ])
  if (auftragRes.error) throw new AktionsFehler(dbFehlerText(auftragRes.error, 'Die Exportaufträge konnten nicht geladen werden'))
  if (nachweisRes.error) throw new AktionsFehler(dbFehlerText(nachweisRes.error, 'Die Nachweise konnten nicht geladen werden'))
  if (cfgRes.error) throw new AktionsFehler(dbFehlerText(cfgRes.error, 'Die Betriebseinstellungen konnten nicht geladen werden'))
  const imZeitraum = auftragRes.data.filter(a => { const d = araDatum(a); return !!d && d >= p.von && d <= p.bis })
  // exportauftrag_positionen hat keine tenant_id – die Zeilen hängen an den mandantengefilterten Aufträgen
  const posRes = await inBloecken<R>(imZeitraum.map(a => String(a.id)), b => alle<R>(supabase.from('exportauftrag_positionen')
    .select('id, exportauftrag_id, menge, einheit, flaschen_je_karton, fuellungen(id,name,jahrgang,glas_g,verschluss_material,verschluss_g,etikett_g)')
    .in('exportauftrag_id', b)
    .order('id')))
  if (posRes.error) throw new AktionsFehler(dbFehlerText(posRes.error, 'Die Positionen der Exportaufträge konnten nicht geladen werden'))
  const positionen = new Map<string, R[]>()
  for (const x of posRes.data) positionen.set(String(x.exportauftrag_id), [...(positionen.get(String(x.exportauftrag_id)) ?? []), x])
  const nachweise = new Map<string, number>()
  for (const n of nachweisRes.data) nachweise.set(String(n.exportauftrag_id), (nachweise.get(String(n.exportauftrag_id)) ?? 0) + 1)
  const cfg = (cfgRes.data ?? {}) as R
  const warnungen: string[] = []
  const zeilen = araZeilen(imZeitraum, positionen, nachweise, { karton_6_g: cfg.karton_6_g, karton_12_g: cfg.karton_12_g }, p, warnungen)
  if (zeilen.length === 0) warnungen.push(p.nurOffen
    ? 'Im Zeitraum gibt es keinen noch nicht gemeldeten Export mit Nachweis.'
    : 'Im Zeitraum gibt es keinen Export mit Nachweis – gezählt werden Exportaufträge ab „Versendet“ in die EU oder ein Drittland, zu denen ein Ausfuhr- bzw. Gelangensnachweis abgelegt ist.')
  return { zeilen, warnungen, summen: araSummen(zeilen), lizenz: istAraLizenz(cfg.ara_lizenz) ? cfg.ara_lizenz : null }
}
