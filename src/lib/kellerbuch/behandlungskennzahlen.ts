// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { rund } from '../zahl/runden.ts'
// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { vergleicheEreignisse, type Ereignis } from '../wein/mischungsrechnung.ts'
// ── Behandlungskennzahlen je Charge für die BKI-Schnittstelle (KAN-276, 10.10.2026) ──────────────────────────
//
// Die Blätter Lagerstand, Lagerbewegungen, RV zum Eingang und RV zum Ausgang führen je Posten die Spalten Anreicherung
// kg/hl, Süßung g/lt, Konzentrierung %, Entsäuerung g/lt, Säuerung g/lt und Alkoholkorrektur %vol. Quelle sind die
// Kellerbehandlungen der Charge samt der Verwendung im Stoffkonto (KAN-107; Art des Stoffs seit KAN-45). Kumuliert bis
// zum Datum der Zeile (Stichtag bzw. Buchungstag). Isomorph (node:test).
//
// Annahmen (am Ticket KAN-276 dokumentiert, Fragen an die BKI unter KAN-38):
//   B1 Zuordnung: Stoff der Art Zucker, RTK oder KTM → Süßung, wenn der Behandlungstyp nach Süßung klingt (süß, Dosage,
//      Süßreserve), sonst Anreicherung; Säuerungs- bzw. Entsäuerungsmittel → Säuerung bzw. Entsäuerung. Ohne Stoff
//      entscheidet der Name des Behandlungstyps (Anreicherung/Zucker, Süßung, Konzentrierung/Umkehrosmose/Kryo,
//      Säuerung, Entsäuerung, Alkohol). „Säurekorrektur“ ohne Stoff ist nicht eindeutig → Hinweis, kein Wert.
//   B2 Menge: Masse des Mittels je Volumen der Charge bei der Behandlung (Ist-Volumen der Behandlung, sonst Menge der
//      Charge heute – Hinweis). Anreicherung und Süßung als Zucker-Äquivalent (Entscheidung Jörgen 10.10.2026): Zucker und
//      RTK-Pulver 1:1, RTK flüssig und KTM mit 65 % Zucker (≈ 65 °Brix), in Litern mit 1,32 kg/l, also 0,858 kg Zucker je
//      Liter. Mengen, die
//      schon je Volumen erfasst sind (g/l, kg/hl), gehen direkt ein. Konzentrierung und Alkoholkorrektur nur aus Mengen in
//      % bzw. %vol.
//   B3 Kumuliert: Summe der Werte aller Behandlungen der Charge bis zum Datum. Seit KAN-277 (Entscheidung Jörgen
//      15.12.2026) vererbt: Bei Umzug, Verschnitt und Produktion bringt die Quelle ihre bis dahin kumulierten Kennzahlen
//      mit, das Ziel trägt danach den nach Litern gewichteten Mittelwert aus eigenem Bestand und Zugang
//      (`kennzahlenVererbt`, Bewegungen aus dem Bewegungsgraphen der Mischungsrechnung). Zugänge ohne Behandlung (Lese,
//      Zukauf, Zusatzvolumen einer Produktion) verdünnen, Abgänge und Bestandskorrekturen ändern die Kennzahl nicht.
//      Konzentrierung % und Alkoholkorrektur %vol werden ebenso gemittelt (Näherung). Offen bei der BKI (KAN-38).
//   B4 Stornierte Behandlungen und stornierte Stoffbuchungen zählen nicht.

export type KennzahlArt = 'anreicherung' | 'suessung' | 'konzentrierung' | 'entsaeuerung' | 'saeuerung' | 'alkoholkorrektur'

export const KENNZAHL_ARTEN: readonly KennzahlArt[] = ['anreicherung', 'suessung', 'konzentrierung', 'entsaeuerung', 'saeuerung', 'alkoholkorrektur']

export type Behandlungskennzahlen = Record<KennzahlArt, number | null>

/** Eine Behandlung bzw. Stoffverwendung einer Charge */
export type KennzahlBehandlung = {
  id: string
  weinausbauId: string
  datum: string
  /** Name des Behandlungstyps bzw. Zweck der Stoffbuchung */
  typName: string | null
  menge: number | null
  einheit: string | null
  /** Ist-Volumen der Charge bei der Behandlung (Liter) */
  volumenLiter: number | null
  stoffArt?: string | null
  stoffEinheit?: string | null
  /** verwendete Stoffmenge (positiv) */
  stoffMenge?: number | null
  /** Erfassungszeitpunkt – Reihenfolge gegenüber Bewegungen desselben Tages (KAN-277) */
  erfasst?: string | null
}

/** B2: Dichte für Liter-Stoffe (RTK flüssig, KTM ≈ 65 °Brix) */
export const DICHTE_KONZENTRAT_KG_JE_L = 1.32
/** B2: Zuckergehalt (Masseanteil) je Stoffart für das Zucker-Äquivalent */
export const ZUCKERGEHALT: Readonly<Record<string, number>> = { zucker: 1, rtk_pulver: 1, rtk_fluessig: 0.65, ktm: 0.65 }

const SUESS = /s(ü|ue)(ß|ss)|dosage/i
const ZUCKER_ARTEN = new Set(['zucker', 'rtk_fluessig', 'rtk_pulver', 'ktm'])

/** B1: Kennzahl einer Behandlung (null = keine bzw. nicht eindeutig) */
export function kennzahlArt(b: Pick<KennzahlBehandlung, 'typName' | 'stoffArt'>): KennzahlArt | null {
  const n = b.typName ?? ''
  if (b.stoffArt && ZUCKER_ARTEN.has(b.stoffArt)) return SUESS.test(n) ? 'suessung' : 'anreicherung'
  if (b.stoffArt === 'saeuerungsmittel') return 'saeuerung'
  if (b.stoffArt === 'entsaeuerungsmittel') return 'entsaeuerung'
  if (/entalkohol|alkohol/i.test(n)) return 'alkoholkorrektur'
  if (/konzentr|umkehrosmose|kryo/i.test(n)) return 'konzentrierung'
  if (/ents(ä|ae)uer/i.test(n)) return 'entsaeuerung'
  if (/s(ä|ae)urekorrektur/i.test(n)) return null
  if (/s(ä|ae)uer/i.test(n)) return 'saeuerung'
  if (SUESS.test(n)) return 'suessung'
  if (/anreicher|zucker|chaptal|saccharose/i.test(n)) return 'anreicherung'
  return null
}

/** Ist der Behandlungstyp eine Kennzahl, aber nicht eindeutig (B1 „Säurekorrektur“)? */
export function kennzahlUnklar(b: Pick<KennzahlBehandlung, 'typName' | 'stoffArt'>): boolean {
  return !b.stoffArt && /s(ä|ae)urekorrektur/i.test(b.typName ?? '')
}

const norm = (e: string | null | undefined) => (e ?? '').toLowerCase().replace(/\s+/g, '')

/** Masse in kg aus Menge und Einheit (null = keine Masse) */
function masseKg(menge: number, einheit: string | null | undefined, stoffArt: string | null | undefined): number | null {
  const e = norm(einheit)
  if (e === 'kg') return menge
  if (e === 'g') return menge / 1000
  if (e === 'mg') return menge / 1e6
  if ((e === 'l' || e === 'lt' || e === 'liter') && stoffArt && ZUCKER_ARTEN.has(stoffArt) && stoffArt !== 'zucker') return menge * DICHTE_KONZENTRAT_KG_JE_L
  return null
}

/** B2: Masse als Zucker-Äquivalent (Anreicherung, Süßung); andere Stoffe unverändert */
function zuckerAequivalent(kg: number, art: KennzahlArt, stoffArt: string | null | undefined): number {
  if ((art !== 'anreicherung' && art !== 'suessung') || !stoffArt) return kg
  return kg * (ZUCKERGEHALT[stoffArt] ?? 1)
}

/** B2: Wert einer Behandlung in der Einheit ihrer Kennzahl (null = nicht bestimmbar) */
export function kennzahlWert(b: KennzahlBehandlung, art: KennzahlArt): number | null {
  if (art === 'konzentrierung' || art === 'alkoholkorrektur') {
    const e = norm(b.einheit)
    return b.menge != null && (e === '%' || e === '%vol' || e === 'vol%') ? b.menge : null
  }
  // schon je Volumen erfasst
  const e = norm(b.einheit)
  if (b.menge != null && !b.stoffMenge) {
    if (e === 'kg/hl') return art === 'anreicherung' ? b.menge : b.menge * 10
    if (e === 'g/l' || e === 'g/lt') return art === 'anreicherung' ? b.menge / 10 : b.menge
  }
  const kg = b.stoffMenge != null && b.stoffMenge > 0
    ? masseKg(b.stoffMenge, b.stoffEinheit, b.stoffArt)
    : b.menge != null ? masseKg(b.menge, b.einheit, b.stoffArt) : null
  if (kg == null || !b.volumenLiter || b.volumenLiter <= 0) return null
  const z = zuckerAequivalent(kg, art, b.stoffArt)
  return art === 'anreicherung' ? z / (b.volumenLiter / 100) : z * 1000 / b.volumenLiter
}

const LEER: Behandlungskennzahlen = { anreicherung: null, suessung: null, konzentrierung: null, entsaeuerung: null, saeuerung: null, alkoholkorrektur: null }

/** B3: Kennzahlen einer Charge kumuliert bis einschließlich `bis` (null = ohne Datumsgrenze) */
export function kennzahlenBis(behandlungen: readonly KennzahlBehandlung[], weinausbauId: string | null | undefined, bis: string | null): Behandlungskennzahlen {
  if (!weinausbauId) return { ...LEER }
  const aus: Behandlungskennzahlen = { ...LEER }
  for (const b of behandlungen) {
    if (b.weinausbauId !== weinausbauId || (bis && b.datum > bis)) continue
    const art = kennzahlArt(b)
    if (!art) continue
    const w = kennzahlWert(b, art)
    if (w == null) continue
    aus[art] = rund((aus[art] ?? 0) + w, 3)
  }
  return aus
}

/** Index je Charge (für viele Zeilen) */
export function kennzahlenIndex(behandlungen: readonly KennzahlBehandlung[]): (weinausbauId: string | null | undefined, bis: string | null) => Behandlungskennzahlen {
  const je = new Map<string, KennzahlBehandlung[]>()
  for (const b of behandlungen) (je.get(b.weinausbauId) ?? je.set(b.weinausbauId, []).get(b.weinausbauId)!).push(b)
  return (id, bis) => (id ? kennzahlenBis(je.get(id) ?? [], id, bis) : { ...LEER })
}

const EPS = 1e-9

/**
 * KAN-277 (B3): Kennzahlen je Charge und Datum mit Vererbung über die Bewegungen (Ereignisse des Bewegungsgraphen).
 * Je Charge laufen Bestand und Kennzahlen mit: Eine Behandlung zählt ihren Wert dazu; ein Übertrag mischt den Zugang
 * (Mittel der Quellen, bei Zusatzvolumen verdünnt) nach Litern in das Ziel; ein Zugang mit eigener Herkunft verdünnt.
 * Abfrage wie `kennzahlenIndex`: Stand nach allen Bewegungen und Behandlungen bis einschließlich `bis`.
 */
export function kennzahlenVererbt(behandlungen: readonly KennzahlBehandlung[], ereignisse: readonly Ereignis[]): (weinausbauId: string | null | undefined, bis: string | null) => Behandlungskennzahlen {
  type Stand = { liter: number; k: Record<KennzahlArt, number> }
  const null6 = (): Record<KennzahlArt, number> => ({ anreicherung: 0, suessung: 0, konzentrierung: 0, entsaeuerung: 0, saeuerung: 0, alkoholkorrektur: 0 })
  const stand = new Map<string, Stand>()
  const verlauf = new Map<string, { datum: string; k: Record<KennzahlArt, number> }[]>()
  const von = (c: string) => { let s = stand.get(c); if (!s) { s = { liter: 0, k: null6() }; stand.set(c, s) } return s }
  const merke = (c: string, datum: string) => {
    const v = verlauf.get(c) ?? verlauf.set(c, []).get(c)!
    const k = { ...von(c).k }
    if (v.length && v[v.length - 1].datum === datum) v[v.length - 1].k = k; else v.push({ datum, k })
  }
  /** `liter` mit den Kennzahlen `k` in die Charge mischen */
  const mische = (c: string, liter: number, k: Record<KennzahlArt, number> | null) => {
    if (liter <= EPS) return
    const s = von(c)
    const alt = Math.max(s.liter, 0)
    for (const a of KENNZAHL_ARTEN) s.k[a] = (s.k[a] * alt + (k ? k[a] : 0) * liter) / (alt + liter)
    s.liter = alt + liter
  }
  type Schritt = { datum: string; erfasst: string; e?: Ereignis; b?: KennzahlBehandlung }
  const schritte: Schritt[] = [
    ...ereignisse.map((e): Schritt => ({ datum: e.datum, erfasst: e.erfasst ?? '9999', e })),
    ...behandlungen.map((b): Schritt => ({ datum: b.datum, erfasst: b.erfasst ?? '9999', b })),
  ].sort((x, y) => {
    if (x.e && y.e) return vergleicheEreignisse(x.e, y.e)
    if (x.datum !== y.datum) return x.datum < y.datum ? -1 : 1
    if (x.erfasst !== y.erfasst) return x.erfasst < y.erfasst ? -1 : 1
    // gleicher Zeitpunkt: Bewegung vor Behandlung
    return x.e ? -1 : y.e ? 1 : (x.b!.id < y.b!.id ? -1 : x.b!.id > y.b!.id ? 1 : 0)
  })
  for (const { datum, e: ev, b } of schritte) {
    const e = ev as Ereignis
    if (b) {
      const art = kennzahlArt(b)
      const w = art ? kennzahlWert(b, art) : null
      if (!art || w == null) continue
      von(b.weinausbauId).k[art] += w
      merke(b.weinausbauId, datum)
    } else if (e.art === 'zugang') {
      mische(e.charge, e.herkunft.reduce((s, h) => s + h.liter, 0), null)
      merke(e.charge, datum)
    } else if (e.art === 'abgang') {
      von(e.charge).liter -= e.liter
    } else if (e.art === 'korrektur') {
      const s = von(e.charge)
      s.liter = e.modus === 'soll' ? e.liter : s.liter + e.liter
    } else if (e.art === 'uebertrag') {
      let pool = 0
      const k = null6()
      for (const q of e.quellen) {
        if (q.liter <= EPS) continue
        const s = von(q.charge)
        for (const a of KENNZAHL_ARTEN) k[a] += s.k[a] * q.liter
        pool += q.liter
        s.liter -= q.liter
      }
      const ziel = e.ziele.reduce((s, z) => s + Math.max(z.liter, 0), 0)
      // Zusatzvolumen (Produktion) verdünnt; Schwund beim Übertrag konzentriert nicht
      const basis = Math.max(pool, ziel)
      if (basis > EPS) for (const a of KENNZAHL_ARTEN) k[a] /= basis
      for (const z of e.ziele) { mische(z.charge, z.liter, pool > EPS ? k : null); merke(z.charge, datum) }
    }
  }
  return (id, bis) => {
    const aus: Behandlungskennzahlen = { ...LEER }
    const v = id ? verlauf.get(id) : undefined
    if (!v) return aus
    let letzter: Record<KennzahlArt, number> | null = null
    for (const x of v) { if (bis && x.datum > bis) break; letzter = x.k }
    if (letzter) for (const a of KENNZAHL_ARTEN) { const w = rund(letzter[a], 3); if (Math.abs(w) >= 0.0005) aus[a] = w }
    return aus
  }
}

/** Hinweise zu Behandlungen, die eine Kennzahl wären, aber keinen Wert ergeben */
export function kennzahlHinweise(behandlungen: readonly KennzahlBehandlung[], mitSchaetzvolumen = 0): string[] {
  const unklar = behandlungen.filter(kennzahlUnklar).length
  const ohneWert = behandlungen.filter(b => { const a = kennzahlArt(b); return a !== null && kennzahlWert(b, a) == null }).length
  const h: string[] = []
  if (unklar > 0) h.push(`${unklar} Behandlung(en) „Säurekorrektur“ ohne Stoff aus dem Stoffkonto – nicht als Säuerung oder Entsäuerung zuordenbar, bitte Stoff angeben.`)
  if (ohneWert > 0) h.push(`${ohneWert} Behandlung(en) ohne verwertbare Menge bzw. Einheit (kg, g, l bei RTK/KTM, g/l, kg/hl, %, %vol) oder ohne Volumen – in den Kennzahlen nicht enthalten.`)
  if (mitSchaetzvolumen > 0) h.push(`${mitSchaetzvolumen} Behandlung(en) ohne Ist-Volumen – Kennzahl auf die heutige Menge der Charge bezogen.`)
  return h
}

/** Behandlungen aus geladenen Zeilen (keller_behandlungen samt Typ, kellermittel_buchungen samt Stoff) zusammenführen */
export function kennzahlBehandlungen(
  behandlungen: readonly Record<string, unknown>[], stoffbuchungen: readonly Record<string, unknown>[], chargenLiter: ReadonlyMap<string, number>,
): { liste: KennzahlBehandlung[]; mitSchaetzvolumen: number } {
  const zahl = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const storniert = new Set(stoffbuchungen.map(s => str(s.storno_von_id)).filter(Boolean) as string[])
  const verwendung = stoffbuchungen.filter(s => s.art === 'verwendung' && !s.storno_von_id && !storniert.has(String(s.id)))
  const jeBehandlung = new Map<string, Record<string, unknown>>()
  for (const s of verwendung) if (s.keller_behandlung_id) jeBehandlung.set(String(s.keller_behandlung_id), s)
  let mitSchaetzvolumen = 0
  const volumen = (ist: unknown, charge: string) => {
    const v = zahl(ist)
    if (v && v > 0) return v
    const heute = chargenLiter.get(charge) ?? null
    return heute
  }
  const liste: KennzahlBehandlung[] = []
  for (const b of behandlungen) {
    const charge = str(b.weinausbau_id)
    if (!charge || b.storniert_am) continue
    const s = jeBehandlung.get(String(b.id))
    const stoff = (s?.kellermittel ?? null) as Record<string, unknown> | null
    const k: KennzahlBehandlung = {
      id: String(b.id), weinausbauId: charge, datum: String(b.datum ?? '').slice(0, 10),
      typName: str((b.typ as Record<string, unknown> | null)?.name) ?? str(b.typ_name_snapshot),
      menge: zahl(b.menge), einheit: str(b.einheit), volumenLiter: volumen(b.volumen_liter_ist, charge),
      stoffArt: str(stoff?.art), stoffEinheit: str(stoff?.einheit), stoffMenge: s ? Math.abs(zahl(s.menge) ?? 0) : null,
      erfasst: str(b.created_at),
    }
    if (!(zahl(b.volumen_liter_ist) ?? 0) && kennzahlArt(k)) mitSchaetzvolumen++
    liste.push(k)
  }
  // Stoffverwendungen ohne Behandlung (direkt im Stoffkonto gebucht)
  for (const s of verwendung) {
    const charge = str(s.weinausbau_id)
    if (s.keller_behandlung_id || !charge) continue
    const stoff = (s.kellermittel ?? null) as Record<string, unknown> | null
    const k: KennzahlBehandlung = {
      id: `stoff:${s.id}`, weinausbauId: charge, datum: String(s.datum ?? '').slice(0, 10), typName: str(s.zweck),
      menge: null, einheit: null, volumenLiter: chargenLiter.get(charge) ?? null,
      stoffArt: str(stoff?.art), stoffEinheit: str(stoff?.einheit), stoffMenge: Math.abs(zahl(s.menge) ?? 0),
      erfasst: str(s.erstellt_am),
    }
    if (kennzahlArt(k)) mitSchaetzvolumen++
    liste.push(k)
  }
  return { liste, mitSchaetzvolumen }
}
