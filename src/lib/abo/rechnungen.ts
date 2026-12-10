// ── Abo-Rechnungen des Betriebs (KAN-489, 02.12.2026) ───────────────────────────────────────────────────
//
// „Abo & Rechnungen“ (System): Die Betriebsleitung sieht die Rechnungen, die der Plattformbetreiber dem Betrieb für
// sein Abo stellt (Paket, Zusatzmandanten, Premium-Support), und lädt sie als PDF. Quelle ist Stripe – live zum
// Stripe-Kunden des aktiven Betriebs, ohne eigene Tabelle (Entscheidung Jörgen 02.12.2026). Hier steht die reine
// Abbildung Stripe-Rechnung → Zeile der Liste, die Besitzprüfung für den PDF-Abruf und die Prüfung der PDF-Adresse.
// Isomorph und ohne '@/'-Importe (node:test).

// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { rund2 } from '../zahl/runden.ts'
// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { wienTag } from '../datum/wien.ts'

/** Höchstzahl der angezeigten Rechnungen (eine Stripe-Seite) */
export const ABO_RECHNUNGEN_MAX = 100

export type AboRechnungStatus = 'bezahlt' | 'offen' | 'storniert' | 'uneinbringlich'

export const ABO_RECHNUNG_STATUS: Record<AboRechnungStatus, { label: string; farbe: string }> = {
  bezahlt:        { label: 'Bezahlt',        farbe: 'bg-s112-ok-bg text-s112-ok-fg' },
  offen:          { label: 'Offen',          farbe: 'bg-s112-warn-bg text-s112-warn-fg' },
  storniert:      { label: 'Storniert',      farbe: 'bg-[#F2F3F5] text-s112-text-2' },
  uneinbringlich: { label: 'Uneinbringlich', farbe: 'bg-s112-err-bg text-s112-err-fg' },
}

export type AboRechnung = {
  /** Stripe-ID der Rechnung (in_…) – Schlüssel für den PDF-Abruf */
  id: string
  /** Rechnungsnummer laut Stripe; null, solange Stripe keine vergeben hat */
  nummer: string | null
  /** Rechnungsdatum (Wiener Kalendertag, JJJJ-MM-TT) */
  datum: string
  /** Abrechnungszeitraum (erster und letzter Tag), null ohne Positionen */
  von: string | null
  bis: string | null
  netto: number
  ust: number
  brutto: number
  /** noch zu zahlen (nur bei offenen Rechnungen > 0) */
  offen: number
  waehrung: string
  status: AboRechnungStatus
  /** Stripe hat zu dieser Rechnung eine Gutschrift ausgestellt */
  gutschrift: boolean
  /** Stripe bietet ein PDF an */
  pdf: boolean
}

/** Ausschnitt einer Stripe-Rechnung, den die Abbildung braucht (Stripe.Invoice passt strukturell) */
export type StripeRechnungRoh = {
  id?: string | null
  number?: string | null
  status?: string | null
  created?: number | null
  /** „Date of issue“ am PDF, falls von Hand gesetzt – sonst der Zeitpunkt der Fertigstellung */
  effective_at?: number | null
  status_transitions?: { finalized_at?: number | null } | null
  currency?: string | null
  customer?: string | { id?: string | null } | null
  subtotal_excluding_tax?: number | null
  total_excluding_tax?: number | null
  subtotal?: number | null
  tax?: number | null
  total?: number | null
  amount_remaining?: number | null
  invoice_pdf?: string | null
  pre_payment_credit_notes_amount?: number | null
  post_payment_credit_notes_amount?: number | null
  lines?: { data?: Array<{ proration?: boolean | null; period?: { start?: number | null; end?: number | null } | null }> | null } | null
}

const STATUS_VON_STRIPE: Record<string, AboRechnungStatus> = {
  paid: 'bezahlt', open: 'offen', void: 'storniert', uncollectible: 'uneinbringlich',
}

const cent = (n: number | null | undefined): number => rund2((typeof n === 'number' && Number.isFinite(n) ? n : 0) / 100)
const tagAus = (sekunden: number): string => wienTag(new Date(sekunden * 1000))

/** Stripe-Kunde einer Rechnung (ID), auch wenn Stripe das Kundenobjekt mitliefert */
export function kundeDerRechnung(inv: StripeRechnungRoh | null | undefined): string | null {
  const k = inv?.customer
  if (typeof k === 'string') return k || null
  return (k && typeof k.id === 'string' && k.id) || null
}

/**
 * Gehört die Rechnung zum Stripe-Kunden des Betriebs? Die Sicherheitsgrenze des PDF-Abrufs: ohne Kunden am Betrieb
 * bzw. an der Rechnung immer false – nie „beide leer = gleich“.
 */
export function gehoertZuKunde(inv: StripeRechnungRoh | null | undefined, kundeId: string | null | undefined): boolean {
  const k = kundeDerRechnung(inv)
  return !!k && !!kundeId && k === kundeId
}

/** Stripe-Rechnungs-ID aus der Adresse – nur das Format in_…, sonst null (kein Aufruf bei Stripe mit Fremdtext) */
export function rechnungsIdAus(roh: unknown): string | null {
  return typeof roh === 'string' && /^in_[A-Za-z0-9]{6,120}$/.test(roh) ? roh : null
}

/** Abrechnungszeitraum: die laufende Position (ohne anteilige Verrechnung), sonst die erste Position */
function zeitraum(inv: StripeRechnungRoh): { von: string | null; bis: string | null } {
  const zeilen = inv.lines?.data ?? []
  const zeile = zeilen.find(z => !z.proration && z.period?.start && z.period?.end) ?? zeilen.find(z => z.period?.start && z.period?.end)
  const start = zeile?.period?.start, ende = zeile?.period?.end
  if (!start || !ende) return { von: null, bis: null }
  // Stripe nennt als Ende den Beginn des nächsten Zeitraums – der letzte Tag ist die Sekunde davor
  return { von: tagAus(start), bis: tagAus(Math.max(start, ende - 1)) }
}

/**
 * Rechnungsdatum wie auf dem PDF: Stripe druckt effective_at bzw. den Zeitpunkt der Fertigstellung – nicht created.
 * Abo-Rechnungen entstehen als Entwurf und werden rund eine Stunde später fertiggestellt; um Mitternacht läge die
 * Liste sonst einen Tag vor dem PDF. created nur als Ersatz, falls beides fehlt.
 */
export function rechnungsZeitpunkt(inv: StripeRechnungRoh): number | null {
  const z = inv.effective_at ?? inv.status_transitions?.finalized_at ?? inv.created
  return typeof z === 'number' && Number.isFinite(z) ? z : null
}

/** Stripe-Rechnung → Zeile der Liste; null für Entwürfe und Unbekanntes (Stripe hat sie dem Kunden noch nicht gestellt) */
export function aboRechnungAus(inv: StripeRechnungRoh | null | undefined): AboRechnung | null {
  if (!inv || typeof inv.id !== 'string' || !inv.id) return null
  const status = STATUS_VON_STRIPE[String(inv.status ?? '')]
  const zeitpunkt = rechnungsZeitpunkt(inv)
  if (!status || zeitpunkt === null) return null
  const brutto = cent(inv.total)
  // netto wie auf der Rechnung ausgewiesen; ältere Rechnungen ohne das Feld: brutto − USt
  const ust = cent(inv.tax)
  const nettoRoh = inv.total_excluding_tax ?? inv.subtotal_excluding_tax
  const netto = typeof nettoRoh === 'number' ? cent(nettoRoh) : rund2(brutto - ust)
  return {
    id: inv.id,
    nummer: (inv.number ?? '').trim() || null,
    datum: tagAus(zeitpunkt),
    ...zeitraum(inv),
    netto, ust, brutto,
    offen: status === 'offen' ? cent(inv.amount_remaining) : 0,
    waehrung: String(inv.currency ?? 'eur').toUpperCase(),
    status,
    gutschrift: (inv.pre_payment_credit_notes_amount ?? 0) > 0 || (inv.post_payment_credit_notes_amount ?? 0) > 0,
    pdf: !!pdfAdresseOk(inv.invoice_pdf),
  }
}

/** Liste für die Seite: ohne Entwürfe, neueste zuerst (Datum, dann Nummer, dann ID – feste Reihenfolge am selben Tag) */
export function aboRechnungenAus(rohe: ReadonlyArray<StripeRechnungRoh | null | undefined>): AboRechnung[] {
  return rohe.map(aboRechnungAus).filter((r): r is AboRechnung => !!r)
    .sort((a, b) => b.datum.localeCompare(a.datum) || (b.nummer ?? '').localeCompare(a.nummer ?? '') || b.id.localeCompare(a.id))
}

/**
 * PDF-Adresse von Stripe prüfen, bevor der Server sie abruft: nur https und nur Stripe (stripe.com und Unterdomänen) –
 * sonst null. Schützt davor, dass der Server eine beliebige Adresse abruft, falls das Feld je etwas anderes enthält.
 */
export function pdfAdresseOk(roh: unknown): string | null {
  if (typeof roh !== 'string' || !roh) return null
  let u: URL
  try { u = new URL(roh) } catch { return null }
  if (u.protocol !== 'https:' || u.username || u.password) return null
  const host = u.hostname.toLowerCase()
  return host === 'stripe.com' || host.endsWith('.stripe.com') ? u.href : null
}

/**
 * Ziel einer Weiterleitung beim PDF-Abruf prüfen: wie pdfAdresseOk, dazu die Datei-Hosts, auf die Stripe das PDF
 * ausliefert (Befund Testkauf im Live-Konto 10.12.2026: „unerwartete Weiterleitung“) – stripeusercontent.com und
 * Amazon S3 (signierte Download-Adressen). Nur https, keine Zugangsdaten in der Adresse, keine IP-Adressen.
 * Die Startadresse bleibt auf stripe.com beschränkt (pdfAdresseOk); nur Stripe selbst kann hierher weiterleiten.
 */
export function pdfWeiterleitungOk(roh: unknown): string | null {
  const stripe = pdfAdresseOk(roh)
  if (stripe) return stripe
  if (typeof roh !== 'string' || !roh) return null
  let u: URL
  try { u = new URL(roh) } catch { return null }
  if (u.protocol !== 'https:' || u.username || u.password) return null
  const host = u.hostname.toLowerCase()
  const erlaubt = host === 'stripeusercontent.com' || host.endsWith('.stripeusercontent.com')
    || host === 's3.amazonaws.com' || /^[a-z0-9.-]+\.s3[.-]([a-z0-9-]+\.)?amazonaws\.com$/.test(host) || /^s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(host)
  return erlaubt ? u.href : null
}

/** Obergrenze für ein Rechnungs-PDF (Stripe-Rechnungen haben wenige hundert kB) und Zeitlimit je Abruf */
export const PDF_MAX_BYTES = 10 * 1024 * 1024
export const PDF_ZEITLIMIT_MS = 15_000
const PDF_MAX_WEITERLEITUNGEN = 3

export type PdfAbruf = { ok: true; pdf: ArrayBuffer } | { ok: false; meldung: string }
type AbrufAntwort = { status: number; ok: boolean; headers: { get(name: string): string | null }; arrayBuffer(): Promise<ArrayBuffer> }
type AbrufFn = (adresse: string, init: { redirect: 'manual'; cache: 'no-store'; signal?: AbortSignal }) => Promise<AbrufAntwort>

/**
 * Rechnungs-PDF bei Stripe abholen. Weiterleitungen folgt der Server nur von Hand und nur zu Adressen, die
 * pdfWeiterleitungOk bestehen (höchstens drei) – nie ungeprüft zu einer Adresse, die eine Antwort vorgibt. Mit Zeitlimit,
 * Größenbegrenzung und Prüfung, dass wirklich ein PDF kommt (keine HTML-Fehlerseite als PDF ausliefern).
 */
export async function holeRechnungsPdf(start: string, abruf: AbrufFn, zeitlimitMs: number = PDF_ZEITLIMIT_MS): Promise<PdfAbruf> {
  let adresse = pdfAdresseOk(start)
  for (let schritt = 0; adresse && schritt <= PDF_MAX_WEITERLEITUNGEN; schritt++) {
    let res: AbrufAntwort
    try {
      res = await abruf(adresse, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(zeitlimitMs) })
    } catch {
      return { ok: false, meldung: 'Das PDF konnte nicht von Stripe geladen werden (keine Antwort). Bitte später erneut versuchen.' }
    }
    if (res.status >= 300 && res.status < 400) {
      const ziel = res.headers.get('location')
      let naechste: string | null = null
      try { naechste = ziel ? pdfWeiterleitungOk(new URL(ziel, adresse).href) : null } catch { naechste = null }
      if (!naechste) {
        // nur der Host ins Log (die Adresse selbst ist ein geheimer Download-Link) – damit eine neue Stripe-Adresse auffällt
        let zielHost = '(keine)'
        try { if (ziel) zielHost = new URL(ziel, adresse).host } catch { zielHost = '(ungültig)' }
        console.warn(`[Abo-Rechnungen] PDF-Weiterleitung nicht erlaubt: HTTP ${res.status} → ${zielHost}`)
      }
      adresse = naechste
      continue
    }
    if (!res.ok) return { ok: false, meldung: `Das PDF konnte nicht von Stripe geladen werden (HTTP ${res.status}).` }
    if (Number(res.headers.get('content-length') ?? 0) > PDF_MAX_BYTES) return { ok: false, meldung: 'Das PDF von Stripe ist unerwartet groß.' }
    let pdf: ArrayBuffer
    try { pdf = await res.arrayBuffer() } catch {
      return { ok: false, meldung: 'Das PDF konnte nicht von Stripe geladen werden (Übertragung abgebrochen). Bitte später erneut versuchen.' }
    }
    if (pdf.byteLength > PDF_MAX_BYTES) return { ok: false, meldung: 'Das PDF von Stripe ist unerwartet groß.' }
    if (String.fromCharCode(...new Uint8Array(pdf.slice(0, 5))) !== '%PDF-') return { ok: false, meldung: 'Stripe hat kein PDF geliefert. Bitte später erneut versuchen.' }
    return { ok: true, pdf }
  }
  return { ok: false, meldung: 'Das PDF konnte nicht von Stripe geladen werden (unerwartete Weiterleitung).' }
}

/** Dateiname des PDFs – nur unkritische Zeichen (Content-Disposition) */
export function rechnungDateiname(nummer: string | null | undefined, id: string): string {
  const kern = String(nummer ?? '').trim() || id
  return `software112_Rechnung_${kern.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'Abo'}.pdf`
}

const MONATE = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const tagText = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`

/** Rechnungsdatum als TT.MM.JJJJ */
export function rechnungDatumText(iso: string): string {
  return tagText(iso)
}

/**
 * Abrechnungszeitraum als Text: ein voller Kalendermonat → „Dezember 2026“, sonst „15.11.2026 – 14.12.2026“,
 * ein einzelner Tag (anteilige Rechnung) → das Datum; ohne Zeitraum „–“.
 */
export function zeitraumText(von: string | null, bis: string | null): string {
  if (!von || !bis) return '–'
  if (von === bis) return tagText(von)
  const [j, m] = [Number(von.slice(0, 4)), Number(von.slice(5, 7))]
  const letzter = new Date(Date.UTC(j, m, 0)).getUTCDate()
  if (von.slice(8, 10) === '01' && bis === `${von.slice(0, 8)}${String(letzter).padStart(2, '0')}`) return `${MONATE[m - 1]} ${j}`
  return `${tagText(von)} – ${tagText(bis)}`
}

// ── Zustand der Seite ───────────────────────────────────────────────────────────────────────────────────

export type AboRechnungenStand =
  | { art: 'verbund'; hauptName: string | null }          // Submandant: der Hauptmandant bekommt die Rechnungen
  | { art: 'ohne_kunde' }                                 // noch kein Stripe-Kunde (Pilot, Demo, vor dem ersten Abo)
  | { art: 'nicht_eingerichtet' }                         // Plattform ohne Stripe-Schlüssel
  | { art: 'fehler'; meldung: string }                    // Stripe nicht erreichbar – nie als leere Liste zeigen
  | { art: 'liste'; rechnungen: AboRechnung[]; weitere: boolean }

/** Was die Seite vor dem Abruf bei Stripe schon weiß – null = Rechnungen abrufen */
export function standOhneAbruf(e: { abrechnungUeber: string | null | undefined; hauptName?: string | null; kundeId: string | null | undefined; stripeSchluessel: boolean }): AboRechnungenStand | null {
  if (e.abrechnungUeber) return { art: 'verbund', hauptName: e.hauptName ?? null }
  if (!e.kundeId) return { art: 'ohne_kunde' }
  if (!e.stripeSchluessel) return { art: 'nicht_eingerichtet' }
  return null
}
