// KAN-489 (02.12.2026) – „Abo & Rechnungen“ unter System: Liste der Abo-Rechnungen des aktiven Betriebs (live aus
// Stripe) mit PDF je Rechnung. Geprüft: Abbildung Stripe-Rechnung → Zeile (Beträge, Zeitraum, Status, ohne Entwürfe),
// Besitzprüfung für den PDF-Abruf (fremder Stripe-Kunde nie), PDF-Adresse nur https bei Stripe, Zustände der Seite
// (Submandant, ohne Kunde, ohne Stripe) und die Verdrahtung: nur Betriebsleitung, Zwei-Faktor, Reihenfolge der Prüfungen.
//
// Aufruf:  npm run -s test:csv

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as ar from '../../src/lib/abo/rechnungen.ts'
import { seitenBereich } from '../../src/lib/navigation/seitenBereich.ts'

const quelle = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
/** Sekunden seit 1970 für einen Zeitpunkt in UTC */
const s = (iso) => Math.floor(Date.parse(iso) / 1000)

/** Monatsrechnung Dezember 2026: 399,00 netto + 79,80 USt = 478,80 – Zeitraum 01.12. bis 01.01. (Ende exklusiv), Wiener Zeit */
const monat = (mehr = {}) => ({
  id: 'in_1Dezember2026', number: 'S112-0007', status: 'paid', created: s('2026-11-30T23:30:00Z'), currency: 'eur',
  customer: 'cus_eigen', total_excluding_tax: 39900, tax: 7980, total: 47880, amount_remaining: 0,
  invoice_pdf: 'https://pay.stripe.com/invoice/acct_1/in_1Dezember2026/pdf?s=ap',
  lines: { data: [{ proration: false, period: { start: s('2026-11-30T23:00:00Z'), end: s('2026-12-31T23:00:00Z') } }] },
  ...mehr,
})

describe('KAN-489: Stripe-Rechnung → Zeile der Liste', () => {
  test('Monatsrechnung: Nummer, Datum und Zeitraum in Wiener Zeit, netto/USt/brutto in Euro', () => {
    assert.deepEqual(ar.aboRechnungAus(monat()), {
      id: 'in_1Dezember2026', nummer: 'S112-0007', datum: '2026-12-01', von: '2026-12-01', bis: '2026-12-31',
      netto: 399, ust: 79.8, brutto: 478.8, offen: 0, waehrung: 'EUR', status: 'bezahlt', gutschrift: false, pdf: true,
    })
  })

  test('Rechnungsdatum wie am PDF: effective_at, sonst Fertigstellung, sonst created (Review-Befund 1)', () => {
    // Entwurf am 30.11. um 23:30 Wiener Zeit angelegt, eine Stunde später fertiggestellt: 01.12. um 00:30
    const umMitternacht = monat({ created: s('2026-11-30T22:30:00Z'), status_transitions: { finalized_at: s('2026-11-30T23:30:00Z') } })
    assert.equal(ar.aboRechnungAus(umMitternacht).datum, '2026-12-01', 'Tag der Fertigstellung, nicht des Entwurfs (30.11.)')
    assert.equal(ar.aboRechnungAus(monat({ created: s('2026-11-30T22:30:00Z') })).datum, '2026-11-30', 'ohne Fertigstellung: created')
    const vonHand = monat({ effective_at: s('2026-12-15T10:00:00Z'), status_transitions: { finalized_at: s('2026-12-01T10:00:00Z') } })
    assert.equal(ar.aboRechnungAus(vonHand).datum, '2026-12-15', 'von Hand gesetztes Rechnungsdatum gewinnt')
    assert.equal(ar.aboRechnungAus(monat({ created: null, effective_at: null, status_transitions: null })), null)
    // sortiert wird nach diesem Datum
    assert.deepEqual(ar.aboRechnungenAus([
      monat({ id: 'in_frueher', created: s('2026-12-05T10:00:00Z'), status_transitions: { finalized_at: s('2026-12-05T11:00:00Z') } }),
      monat({ id: 'in_spaeter', created: s('2026-12-01T10:00:00Z'), effective_at: s('2026-12-20T10:00:00Z') }),
    ]).map(r => r.id), ['in_spaeter', 'in_frueher'])
  })

  test('Status: offen mit Restbetrag, storniert, uneinbringlich – Entwürfe und Unbekanntes erscheinen nicht', () => {
    const offen = ar.aboRechnungAus(monat({ status: 'open', amount_remaining: 47880 }))
    assert.equal(offen.status, 'offen')
    assert.equal(offen.offen, 478.8)
    assert.equal(ar.aboRechnungAus(monat({ status: 'paid', amount_remaining: 500 })).offen, 0, 'Restbetrag nur bei offenen Rechnungen')
    assert.equal(ar.aboRechnungAus(monat({ status: 'void' })).status, 'storniert')
    assert.equal(ar.aboRechnungAus(monat({ status: 'uncollectible' })).status, 'uneinbringlich')
    assert.equal(ar.aboRechnungAus(monat({ status: 'draft' })), null)
    assert.equal(ar.aboRechnungAus(monat({ status: 'neu_bei_stripe' })), null)
    assert.equal(ar.aboRechnungAus(monat({ id: '' })), null)
    assert.equal(ar.aboRechnungAus(null), null)
    for (const st of Object.keys(ar.ABO_RECHNUNG_STATUS)) assert.ok(ar.ABO_RECHNUNG_STATUS[st].label)
  })

  test('Beträge: Cent kaufmännisch, netto ersatzweise brutto − USt, fehlende Felder = 0', () => {
    const r = ar.aboRechnungAus(monat({ total_excluding_tax: undefined, subtotal_excluding_tax: undefined, tax: 1317, total: 7900 }))
    assert.deepEqual([r.netto, r.ust, r.brutto], [65.83, 13.17, 79])
    const ohne = ar.aboRechnungAus(monat({ total_excluding_tax: null, tax: null, total: 10050 }))
    assert.deepEqual([ohne.netto, ohne.ust, ohne.brutto], [100.5, 0, 100.5])
    assert.equal(ar.aboRechnungAus(monat({ total_excluding_tax: 0, subtotal_excluding_tax: 39900 })).netto, 0, '0 ist ein Wert, kein „fehlt“')
  })

  test('Zeitraum: laufende Position vor anteiliger Verrechnung; ohne Positionen kein Zeitraum', () => {
    const r = ar.aboRechnungAus(monat({ lines: { data: [
      { proration: true, period: { start: s('2026-12-10T10:00:00Z'), end: s('2026-12-31T23:00:00Z') } },
      { proration: false, period: { start: s('2026-12-31T23:00:00Z'), end: s('2027-01-31T23:00:00Z') } },
    ] } }))
    assert.deepEqual([r.von, r.bis], ['2027-01-01', '2027-01-31'])
    const nurAnteilig = ar.aboRechnungAus(monat({ lines: { data: [{ proration: true, period: { start: s('2026-12-10T10:00:00Z'), end: s('2026-12-31T23:00:00Z') } }] } }))
    assert.deepEqual([nurAnteilig.von, nurAnteilig.bis], ['2026-12-10', '2026-12-31'])
    const leer = ar.aboRechnungAus(monat({ lines: { data: [] } }))
    assert.deepEqual([leer.von, leer.bis], [null, null])
    assert.deepEqual([ar.aboRechnungAus(monat({ lines: null })).von], [null])
  })

  test('Gutschrift-Kennzeichen und PDF-Kennzeichen', () => {
    assert.equal(ar.aboRechnungAus(monat({ post_payment_credit_notes_amount: 10000 })).gutschrift, true)
    assert.equal(ar.aboRechnungAus(monat({ pre_payment_credit_notes_amount: 1 })).gutschrift, true)
    assert.equal(ar.aboRechnungAus(monat({ invoice_pdf: null })).pdf, false)
    assert.equal(ar.aboRechnungAus(monat({ invoice_pdf: 'https://boese.example/pdf' })).pdf, false)
  })

  test('Liste: neueste zuerst, feste Reihenfolge am selben Tag, ohne Entwürfe', () => {
    const liste = ar.aboRechnungenAus([
      monat({ id: 'in_aaaaaa', number: 'S112-0005', created: s('2026-10-01T08:00:00Z') }),
      monat({ id: 'in_cccccc', number: 'S112-0008', created: s('2026-12-01T09:00:00Z') }),
      monat({ id: 'in_entwurf', status: 'draft', created: s('2026-12-02T09:00:00Z') }),
      monat({ id: 'in_bbbbbb', number: 'S112-0009', created: s('2026-12-01T07:00:00Z') }),
      null,
    ])
    assert.deepEqual(liste.map(r => r.id), ['in_bbbbbb', 'in_cccccc', 'in_aaaaaa'])
  })
})

describe('KAN-489: Besitzprüfung und PDF-Adresse (Mandantentrennung)', () => {
  test('Rechnung gehört nur zum eigenen Stripe-Kunden – leer ist nie gleich', () => {
    assert.equal(ar.gehoertZuKunde(monat(), 'cus_eigen'), true)
    assert.equal(ar.gehoertZuKunde(monat({ customer: { id: 'cus_eigen' } }), 'cus_eigen'), true)
    assert.equal(ar.gehoertZuKunde(monat(), 'cus_fremd'), false)
    assert.equal(ar.gehoertZuKunde(monat({ customer: { id: 'cus_fremd' } }), 'cus_eigen'), false)
    assert.equal(ar.gehoertZuKunde(monat({ customer: null }), null), false)
    assert.equal(ar.gehoertZuKunde(monat({ customer: '' }), ''), false)
    assert.equal(ar.gehoertZuKunde(monat({ customer: undefined }), undefined), false)
    assert.equal(ar.gehoertZuKunde(null, 'cus_eigen'), false)
    assert.equal(ar.gehoertZuKunde(monat(), null), false)
  })

  test('Rechnungs-ID aus der Adresse: nur in_…', () => {
    assert.equal(ar.rechnungsIdAus('in_1Dezember2026'), 'in_1Dezember2026')
    for (const boese of ['', 'cus_eigen', 'in_', 'in_ab', '../in_123456', 'in_123456/pdf', 'in_123456?x=1', 'in_12 3456', undefined, null, 7])
      assert.equal(ar.rechnungsIdAus(boese), null, String(boese))
  })

  test('PDF-Adresse: nur https und nur Stripe', () => {
    assert.ok(ar.pdfAdresseOk('https://pay.stripe.com/invoice/acct_1/in_1/pdf?s=ap'))
    assert.ok(ar.pdfAdresseOk('https://files.stripe.com/v1/files/x'))
    assert.ok(ar.pdfAdresseOk('https://stripe.com/x'))
    for (const boese of ['http://pay.stripe.com/x', 'https://stripe.com.boese.example/x', 'https://boesestripe.com/x', 'https://user:pw@pay.stripe.com/x',
      'https://169.254.169.254/latest', 'file:///etc/passwd', 'kein-link', '', null, undefined, 5])
      assert.equal(ar.pdfAdresseOk(boese), null, String(boese))
  })

  test('PDF-Abruf: Weiterleitung nur zu Stripe, höchstens drei, Zeitlimit, Größe, wirklich ein PDF (Review-Befund 2)', async () => {
    const pdf = (text = '%PDF-1.7 inhalt') => new TextEncoder().encode(text).buffer
    const antwort = (status, { location, body = pdf(), laenge } = {}) => ({
      status, ok: status >= 200 && status < 300,
      headers: { get: n => (n === 'location' ? location ?? null : n === 'content-length' ? laenge ?? null : null) },
      arrayBuffer: async () => body,
    })
    const mit = (plan) => { const rufe = []; return { rufe, abruf: async (url, init) => { rufe.push({ url, init }); const a = plan[rufe.length - 1]; if (a instanceof Error) throw a; return a } } }
    const START = 'https://pay.stripe.com/invoice/acct_1/in_1/pdf?s=ap'

    let f = mit([antwort(200)])
    const gut = await ar.holeRechnungsPdf(START, f.abruf)
    assert.equal(gut.ok, true)
    assert.equal(f.rufe[0].init.redirect, 'manual', 'nie automatisch weiterleiten')
    assert.ok(f.rufe[0].init.signal, 'mit Zeitlimit')

    f = mit([antwort(302, { location: 'https://files.stripe.com/v1/x.pdf' }), antwort(200)])
    assert.equal((await ar.holeRechnungsPdf(START, f.abruf)).ok, true)
    assert.deepEqual(f.rufe.map(r => r.url), [START, 'https://files.stripe.com/v1/x.pdf'])
    f = mit([antwort(302, { location: '/v1/relativ.pdf' }), antwort(200)])
    assert.equal((await ar.holeRechnungsPdf(START, f.abruf)).ok, true)
    assert.equal(f.rufe[1].url, 'https://pay.stripe.com/v1/relativ.pdf')

    // Regression Testkauf 10.12.2026: Stripe liefert das PDF über einen Datei-Host aus (stripeusercontent bzw. S3)
    for (const ziel of ['https://files.stripeusercontent.com/v1/x.pdf', 'https://stripe-invoices.s3.amazonaws.com/x.pdf?X-Amz-Signature=a',
      'https://s3.eu-west-1.amazonaws.com/bucket/x.pdf', 'https://bucket.s3.us-west-2.amazonaws.com/x.pdf']) {
      f = mit([antwort(302, { location: ziel }), antwort(200)])
      assert.equal((await ar.holeRechnungsPdf(START, f.abruf)).ok, true, ziel)
      assert.equal(f.rufe[1].url, new URL(ziel).href)
    }
    for (const boese of ['https://boese.example/x.pdf', 'http://files.stripeusercontent.com/x.pdf', 'https://stripeusercontent.com.boese.example/x',
      'https://amazonaws.com.boese.example/x', 'https://ec2.amazonaws.com/x', 'https://u:p@bucket.s3.amazonaws.com/x', 'https://169.254.169.254/x']) {
      assert.equal(ar.pdfWeiterleitungOk(boese), null, boese)
    }
    // als Startadresse bleibt nur Stripe selbst erlaubt
    assert.equal(ar.pdfAdresseOk('https://files.stripeusercontent.com/v1/x.pdf'), null)

    for (const ziel of ['https://boese.example/x.pdf', 'http://pay.stripe.com/x.pdf', 'http://169.254.169.254/latest', undefined]) {
      f = mit([antwort(302, { location: ziel }), antwort(200)])
      const r = await ar.holeRechnungsPdf(START, f.abruf)
      assert.equal(r.ok, false, String(ziel))
      assert.equal(f.rufe.length, 1, `fremdes Ziel ${ziel} wird nicht abgerufen`)
    }
    const kette = Array.from({ length: 6 }, () => antwort(302, { location: START }))
    f = mit(kette)
    assert.equal((await ar.holeRechnungsPdf(START, f.abruf)).ok, false)
    assert.equal(f.rufe.length, 4, 'Start + höchstens drei Weiterleitungen')

    assert.equal((await ar.holeRechnungsPdf('https://boese.example/x', mit([antwort(200)]).abruf)).ok, false)
    assert.match((await ar.holeRechnungsPdf(START, mit([antwort(404)]).abruf)).meldung, /HTTP 404/)
    assert.match((await ar.holeRechnungsPdf(START, mit([antwort(200, { body: pdf('<html>Fehler</html>') })]).abruf)).meldung, /kein PDF/)
    assert.match((await ar.holeRechnungsPdf(START, mit([antwort(200, { laenge: String(ar.PDF_MAX_BYTES + 1) })]).abruf)).meldung, /groß/)
    assert.match((await ar.holeRechnungsPdf(START, mit([antwort(200, { body: new ArrayBuffer(ar.PDF_MAX_BYTES + 1) })]).abruf)).meldung, /groß/)
    assert.match((await ar.holeRechnungsPdf(START, mit([new Error('Zeitlimit')]).abruf)).meldung, /keine Antwort/)
  })

  test('Dateiname ohne kritische Zeichen', () => {
    assert.equal(ar.rechnungDateiname('S112-0007', 'in_1'), 'software112_Rechnung_S112-0007.pdf')
    assert.equal(ar.rechnungDateiname(null, 'in_1Dezember2026'), 'software112_Rechnung_in_1Dezember2026.pdf')
    assert.equal(ar.rechnungDateiname('A/B "x"\r\n.pdf', 'in_1'), 'software112_Rechnung_A-B-x-.pdf.pdf')
    assert.doesNotMatch(ar.rechnungDateiname('"; filename=boese', 'in_1'), /["\r\n;/\\]/)
  })
})

describe('KAN-489: Texte und Zustände der Seite', () => {
  test('Zeitraum als Text: voller Monat, Teilzeitraum, einzelner Tag, ohne', () => {
    assert.equal(ar.zeitraumText('2026-12-01', '2026-12-31'), 'Dezember 2026')
    assert.equal(ar.zeitraumText('2027-01-01', '2027-01-31'), 'Jänner 2027')
    assert.equal(ar.zeitraumText('2028-02-01', '2028-02-29'), 'Februar 2028')
    assert.equal(ar.zeitraumText('2027-02-01', '2027-02-27'), '01.02.2027 – 27.02.2027')
    assert.equal(ar.zeitraumText('2026-11-15', '2026-12-14'), '15.11.2026 – 14.12.2026')
    assert.equal(ar.zeitraumText('2026-12-10', '2026-12-10'), '10.12.2026')
    assert.equal(ar.zeitraumText(null, null), '–')
    assert.equal(ar.rechnungDatumText('2026-12-01'), '01.12.2026')
  })

  test('Vor dem Abruf: Submandant vor allem anderen, ohne Kunde, ohne Stripe-Schlüssel, sonst abrufen', () => {
    assert.deepEqual(ar.standOhneAbruf({ abrechnungUeber: 't-haupt', hauptName: 'Weingut Haupt', kundeId: 'cus_x', stripeSchluessel: true }), { art: 'verbund', hauptName: 'Weingut Haupt' })
    assert.deepEqual(ar.standOhneAbruf({ abrechnungUeber: null, kundeId: null, stripeSchluessel: true }), { art: 'ohne_kunde' })
    assert.deepEqual(ar.standOhneAbruf({ abrechnungUeber: null, kundeId: 'cus_x', stripeSchluessel: false }), { art: 'nicht_eingerichtet' })
    assert.equal(ar.standOhneAbruf({ abrechnungUeber: null, kundeId: 'cus_x', stripeSchluessel: true }), null)
  })
})

describe('KAN-489: Verdrahtung', () => {
  const NAV = quelle('src/lib/navigation/index.ts')
  const SEITE = quelle('src/app/(dashboard)/betrieb/rechnungen/page.tsx')
  const ROUTE = quelle('src/app/api/abo/rechnungen/[id]/pdf/route.ts')
  const LADEN = quelle('src/lib/abo/rechnungenLaden.ts')

  test('Navigation: „Abo & Rechnungen“ im Bereich System, nur Betriebsleitung, Lesebereich allgemein', () => {
    const system = NAV.slice(NAV.indexOf("key: 'system'"))
    const zeile = system.split('\n').find(z => z.includes("href: '/betrieb/rechnungen'"))
    assert.ok(zeile, 'Eintrag fehlt im Bereich System')
    assert.match(zeile, /label: 'Abo & Rechnungen'/)
    assert.match(zeile, /adminOnly: true/)
    assert.equal(seitenBereich('/betrieb/rechnungen'), 'allgemein')
    // buildNav blendet adminOnly-Einträge außerhalb von /admin für alle außer system_admin/tenant_admin aus
    assert.match(NAV, /else if \(it\.adminOnly && !isAdmin\)/)
  })

  test('Seite: Guard vor dem Laden, Betrieb aus der Mitgliedschaft, alle Zustände', () => {
    assert.ok(SEITE.indexOf('!canAdmin(membership.role)) redirect(') < SEITE.indexOf('ladeAboRechnungen('), 'Guard vor dem Laden')
    assert.match(SEITE, /ladeAboRechnungen\(.*, membership\.tenantId\)/)
    for (const art of ['verbund', 'ohne_kunde', 'nicht_eingerichtet', 'fehler', 'liste']) assert.ok(SEITE.includes(`'${art}'`), art)
    assert.match(SEITE, /role="alert"/)
    assert.match(SEITE, /\/api\/abo\/rechnungen\/\$\{r\.id\}\/pdf/)
    assert.doesNotMatch(SEITE, /invoice_pdf|hosted_invoice_url/, 'Stripe-Adressen gehen nicht an den Browser')
  })

  test('Laden: Kunde nur über die Betriebs-ID, Lesefehler wirft, Stripe-Fehler wird gemeldet (keine leere Liste)', () => {
    assert.match(LADEN, /\.select\('stripe_customer_id, abrechnung_ueber'\)\.eq\('id', tenantId\)/)
    assert.match(LADEN, /if \(error\) throw new AktionsFehler/)
    assert.match(LADEN, /invoices\.list\(\{ customer: kunde\.kundeId as string, limit: ABO_RECHNUNGEN_MAX \}\)/)
    assert.match(LADEN, /catch \(err\) \{[\s\S]*art: 'fehler'/)
  })

  test('PDF-Route: Zwei-Faktor, Betriebsleitung und Besitzprüfung vor dem Abruf des PDFs', () => {
    const pos = (t) => { const i = ROUTE.indexOf(t); assert.ok(i >= 0, `fehlt: ${t}`); return i }
    const reihenfolge = [
      'await pruefeZweiFaktor()', 'getCurrentMembership()', '!canAdmin(membership.role)', 'rechnungsIdAus(roh)',
      'ladeAboKunde(supabase, membership.tenantId)', 'invoices.retrieve(id)', '!gehoertZuKunde(rechnung, kunde.kundeId)',
      'pdfAdresseOk(rechnung.invoice_pdf)', 'await holeRechnungsPdf(adresse',
    ].map(pos)
    assert.deepEqual(reihenfolge, [...reihenfolge].sort((a, b) => a - b), 'Reihenfolge der Prüfungen')
    assert.match(ROUTE, /kunde\.abrechnungUeber \|\| !kunde\.kundeId \|\| !stripeEingerichtet\(\)\) return antwort\(NICHT_GEFUNDEN, 404\)/)
    assert.match(ROUTE, /!gehoertZuKunde\(rechnung, kunde\.kundeId\) \|\| rechnung\.status === 'draft'\) return antwort\(NICHT_GEFUNDEN, 404\)/)
    assert.match(ROUTE, /'Cache-Control': 'no-store'/)
    assert.doesNotMatch(ROUTE, /export async function (POST|PUT|PATCH|DELETE)/, 'nur lesend')
    assert.doesNotMatch(ROUTE, /redirect\(/, 'kein Weiterleiten auf die Stripe-Adresse')
    assert.doesNotMatch(ROUTE, /redirect: 'follow'/, 'Weiterleitungen nur geprüft (holeRechnungsPdf)')
    // Verweis auf die Rechnungen auf /abo nur im Block der Betriebsleitung (Review-Befund 3)
    const ABO = quelle('src/app/abo/AboClient.tsx')
    const block = ABO.slice(ABO.indexOf('{darfVerwalten && verfuegbarePakete.length > 0 && ('), ABO.indexOf('{darfVerwalten && hatEa && ('))
    assert.ok(block.includes('href="/betrieb/rechnungen"'))
    assert.equal(ABO.split('/betrieb/rechnungen').length, 2, 'nur dieser eine Verweis')
  })

  test('Routenliste und Doku nachgezogen', () => {
    const routen = JSON.parse(quelle('scripts/lesebereich-routen.json')).routen
    assert.ok(routen['abo/rechnungen/[id]/pdf']?.ausnahme?.length >= 15)
    assert.doesNotMatch(quelle('docs/STRIPE_EINRICHTUNG.md'), /Rechnungsliste in software:112 gibt es nicht/)
    assert.match(quelle('docs/STRIPE_EINRICHTUNG.md'), /\/betrieb\/rechnungen/)
    assert.match(quelle('src/app/(dashboard)/hilfe/handbuch/page.tsx'), /Abo & Rechnungen/)
  })
})
