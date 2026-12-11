// Nachrichten: Ordner anlegen/umbenennen/löschen und Mehrfachauswahl (11.12.2026) – Regeln (lib/nachrichten/ordner.ts),
// Graph-Aufrufe mit Drosselung (lib/nachrichten/graph.ts) und die Absicherung der Routen.
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const quelle = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const o = await import('../../src/lib/nachrichten/ordner.ts')
const g = await import('../../src/lib/nachrichten/graph.ts')

const ID = n => `AAMkAGI2T${String(n).padStart(6, '0')}=`
const F = (id, name, extra = {}) => ({ id, name, unread: 0, total: 0, parentId: null, ...extra })

describe('Ordnerbaum', () => {
  test('Standardordner zuerst (nach Art, nicht nach Sprache), eigene alphabetisch, Unterordner unter dem Elternordner', () => {
    const liste = [
      F('z', 'Zahel'), F('k', 'Gelöschte Elemente', { art: 'deleteditems' }), F('a', 'Angebote'),
      F('i', 'Boîte de réception', { art: 'inbox' }), F('s', 'Gesendete Elemente', { art: 'sentitems' }),
      F('a2', 'Zweigelt', { parentId: 'a' }), F('a1', 'Ärger', { parentId: 'a' }), F('a11', 'Alt', { parentId: 'a1' }),
    ]
    const aus = o.sortiereOrdner(liste)
    assert.deepEqual(aus.map(f => f.id), ['i', 's', 'k', 'a', 'a1', 'a11', 'a2', 'z'])
    assert.deepEqual(aus.map(f => f.depth), [0, 0, 0, 0, 1, 2, 1, 0])
  })
  test('ohne Art gilt der Name als Rückfall; Ordner ohne geladenen Elternordner gehen nicht verloren; Schleifen enden', () => {
    const aus = o.sortiereOrdner([F('x', 'Xaver'), F('p', 'Posteingang'), F('w', 'Waise', { parentId: 'fehlt' })])
    assert.deepEqual(aus.map(f => f.id), ['p', 'w', 'x'])
    const schleife = o.sortiereOrdner([F('a', 'A', { parentId: 'b' }), F('b', 'B', { parentId: 'a' })])
    assert.equal(schleife.length, 2)
  })
  test('zugeklappt: alle Nachfahren verschwinden, der Ordner selbst bleibt', () => {
    const liste = o.sortiereOrdner([F('a', 'A'), F('b', 'B', { parentId: 'a' }), F('c', 'C', { parentId: 'b' }), F('d', 'D')])
    assert.deepEqual(o.sichtbareOrdner(liste, new Set(['a'])).map(f => f.id), ['a', 'd'])
    assert.deepEqual(o.sichtbareOrdner(liste, new Set(['b'])).map(f => f.id), ['a', 'b', 'd'])
    assert.deepEqual([...o.teilbaumIds(liste, 'a')].sort(), ['a', 'b', 'c'])
  })
})

describe('Eingaben prüfen', () => {
  test('Ordnername: leer, zu lang, Steuerzeichen, schon vorhanden (ohne Groß-/Kleinschreibung)', () => {
    assert.equal(o.ordnerNameFehler('  Kunden 2026 '), null)
    assert.match(o.ordnerNameFehler('   '), /Ordnernamen eingeben/)
    assert.match(o.ordnerNameFehler(undefined), /Ordnernamen eingeben/)
    assert.match(o.ordnerNameFehler('x'.repeat(o.MAX_ORDNERNAME + 1)), /höchstens 80/)
    assert.match(o.ordnerNameFehler('a\nb'), /unzulässige Zeichen/)
    assert.match(o.ordnerNameFehler('kunden', ['Lieferanten', 'Kunden ']), /gibt es hier bereits/)
  })
  test('Graph-IDs: nur URL-sicheres Base64 – nichts, das den Pfad der Anfrage verändert', () => {
    assert.equal(o.istGraphId(ID(1)), true)
    assert.equal(o.istGraphId('AAMk-_AbC123='), true)
    for (const boese of ['', 'kurz', '../mailFolders/inbox', 'AAMkAGI2T/move?x=1', 'AAMkAGI2T 000001', 'AAMkAGI2T%2F0001', null, 7, {}]) {
      assert.equal(o.istGraphId(boese), false, String(boese))
    }
    assert.equal(o.istOrdnerZiel('deleteditems'), true)
    assert.equal(o.istOrdnerZiel(ID(2)), true)
    assert.equal(o.istOrdnerZiel('msgfolderroot/../x'), false)
  })
  test('IDs einer Anfrage: einzeln oder als Liste, doppelte fallen weg, nie eine Teilmenge', () => {
    assert.deepEqual(o.idsAus({ id: ID(1) }), { ids: [ID(1)] })
    assert.deepEqual(o.idsAus({ ids: [ID(1), ID(2), ID(1)] }), { ids: [ID(1), ID(2)] })
    assert.ok('fehler' in o.idsAus({}))
    assert.ok('fehler' in o.idsAus(null))
    assert.ok('fehler' in o.idsAus({ ids: [] }))
    assert.ok('fehler' in o.idsAus({ ids: [ID(1), '../x'] }))
    assert.ok('fehler' in o.idsAus({ ids: Array.from({ length: o.MAX_STAPEL + 1 }, (_, i) => ID(i)) }))
    assert.ok('ids' in o.idsAus({ ids: Array.from({ length: o.MAX_STAPEL }, (_, i) => ID(i)) }))
  })
})

describe('Mehrfachauswahl', () => {
  const liste = ['a', 'b', 'c', 'd', 'e']
  test('umschalten liefert eine neue Menge', () => {
    const start = new Set(['a'])
    assert.deepEqual([...o.auswahlUmschalten(start, 'b')], ['a', 'b'])
    assert.deepEqual([...o.auswahlUmschalten(start, 'a')], [])
    assert.deepEqual([...start], ['a'])
  })
  test('Umschalt-Klick: Bereich in beide Richtungen, bestehende Auswahl bleibt; ohne Anker nur das Ziel', () => {
    assert.deepEqual([...o.auswahlBereich(liste, new Set(), 'b', 'd')].sort(), ['b', 'c', 'd'])
    assert.deepEqual([...o.auswahlBereich(liste, new Set(['a']), 'd', 'c')].sort(), ['a', 'c', 'd'])
    assert.deepEqual([...o.auswahlBereich(liste, new Set(), null, 'c')], ['c'])
    assert.deepEqual([...o.auswahlBereich(liste, new Set(), 'weg', 'c')], ['c'])
    assert.deepEqual([...o.auswahlBereich(liste, new Set(['a']), 'a', 'unbekannt')], ['a'])
  })
  test('nach dem Entfernen: Auswahl schrumpft; geöffnet wird die nächste darunter, sonst darüber, sonst nichts', () => {
    assert.deepEqual([...o.auswahlBeschraenken(new Set(['a', 'c', 'x']), ['a', 'b'])], ['a'])
    assert.equal(o.naechsteNachEntfernen(liste, new Set(['b', 'c']), 'b'), 'd')
    assert.equal(o.naechsteNachEntfernen(liste, new Set(['d', 'e']), 'e'), 'c')
    assert.equal(o.naechsteNachEntfernen(liste, new Set(['b']), 'd'), 'd')        // geöffnete bleibt
    assert.equal(o.naechsteNachEntfernen(liste, new Set(liste), 'c'), null)
    assert.equal(o.naechsteNachEntfernen(liste, new Set(['a']), null), 'b')
  })
  test('Zahlwort', () => {
    assert.equal(o.nachrichtenText(1), '1 Nachricht')
    assert.equal(o.nachrichtenText(0), '0 Nachrichten')
    assert.equal(o.nachrichtenText(12), '12 Nachrichten')
  })
})

// ── Graph ──
const BASE = 'https://graph.microsoft.com/v1.0/me'
function antwort(status, body, kopf = {}) {
  return { ok: status >= 200 && status < 300, status, headers: { get: k => kopf[k] ?? null }, json: async () => { if (body === undefined) throw new Error('leer'); return body } }
}
/** fetch-Attrappe: `regel(url, init, nr)` liefert die Antwort; protokolliert Aufrufe und die höchste Gleichzeitigkeit */
function attrappe(regel) {
  const aufrufe = []
  const stand = { laufend: 0, max: 0 }
  const fetchFn = async (url, init) => {
    aufrufe.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers.Authorization })
    stand.laufend++; stand.max = Math.max(stand.max, stand.laufend)
    await new Promise(r => setTimeout(r, 2))
    stand.laufend--
    return regel(url, init, aufrufe.length)
  }
  const gewartet = []
  return { aufrufe, stand, gewartet, umg: { fetchFn, warte: async ms => { gewartet.push(ms) } } }
}

describe('Graph: Sammelaktionen', () => {
  test('Verschieben: je Nachricht ein move-Aufruf mit Ziel und Token, höchstens drei gleichzeitig', async () => {
    const a = attrappe(() => antwort(201, { id: 'neu' }))
    const ids = Array.from({ length: 10 }, (_, i) => ID(i))
    const r = await g.verschiebeNachrichten(BASE, 'tok', ids, 'deleteditems', a.umg)
    assert.deepEqual(r, { erledigt: ids, fehlgeschlagen: [], fehler: null })
    assert.equal(a.aufrufe.length, 10)
    assert.ok(a.stand.max <= g.PARALLEL, `gleichzeitig: ${a.stand.max}`)
    assert.deepEqual(a.aufrufe.find(x => x.url === `${BASE}/messages/${ID(3)}/move`), { url: `${BASE}/messages/${ID(3)}/move`, method: 'POST', body: { destinationId: 'deleteditems' }, auth: 'Bearer tok' })
  })
  test('ein Fehler bricht die übrigen nicht ab – erledigte und fehlgeschlagene getrennt, Meldung lesbar', async () => {
    const a = attrappe(url => url.includes(ID(2)) ? antwort(404, { error: { code: 'ErrorItemNotFound', message: 'The specified object was not found in the store.' } }) : antwort(201, {}))
    const r = await g.verschiebeNachrichten(BASE, 'tok', [ID(1), ID(2), ID(3)], ID(9), a.umg)
    assert.deepEqual(r.erledigt, [ID(1), ID(3)])
    assert.deepEqual(r.fehlgeschlagen, [ID(2)])
    assert.match(r.fehler, /inzwischen verschoben oder gelöscht/)
  })
  test('Drosselung (429): wartet laut Retry-After und wiederholt; gibt nach drei Wiederholungen auf', async () => {
    const a = attrappe((url, init, nr) => nr === 1 ? antwort(429, { error: { code: 'ApplicationThrottled' } }, { 'Retry-After': '2' }) : antwort(200, { id: ID(1) }))
    const r = await g.setzeGelesen(BASE, 'tok', [ID(1)], true, a.umg)
    assert.deepEqual(r.erledigt, [ID(1)])
    assert.deepEqual(a.gewartet, [2000])
    assert.deepEqual(a.aufrufe[1], { url: `${BASE}/messages/${ID(1)}`, method: 'PATCH', body: { isRead: true }, auth: 'Bearer tok' })

    const immer = attrappe(() => antwort(429, { error: { code: 'ApplicationThrottled' } }))
    const r2 = await g.setzeGelesen(BASE, 'tok', [ID(1)], false, immer.umg)
    assert.deepEqual(r2.fehlgeschlagen, [ID(1)])
    assert.equal(immer.aufrufe.length, 4)
    assert.match(r2.fehler, /überlastet/)
  })
  test('Netzwerkfehler einer Anfrage zählt als fehlgeschlagen, wirft nicht', async () => {
    const umg = { fetchFn: async url => { if (url.includes(ID(1))) throw new Error('fetch failed'); return antwort(200, {}) }, warte: async () => {} }
    const r = await g.verschiebeNachrichten(BASE, 'tok', [ID(1), ID(2)], ID(9), umg)
    assert.deepEqual(r.erledigt, [ID(2)])
    assert.deepEqual(r.fehlgeschlagen, [ID(1)])
  })
})

describe('Graph: Ordner', () => {
  test('anlegen: oberste Ebene bzw. als Unterordner', async () => {
    const a = attrappe(() => antwort(201, { id: ID(5), displayName: 'Kunden' }))
    await g.ordnerAnlegen(BASE, 'tok', 'Kunden', null, a.umg)
    await g.ordnerAnlegen(BASE, 'tok', 'Zahel', ID(5), a.umg)
    assert.deepEqual(a.aufrufe.map(x => [x.method, x.url, x.body]), [
      ['POST', `${BASE}/mailFolders`, { displayName: 'Kunden' }],
      ['POST', `${BASE}/mailFolders/${ID(5)}/childFolders`, { displayName: 'Zahel' }],
    ])
  })
  test('vorhandener Name wird verständlich gemeldet', async () => {
    const a = attrappe(() => antwort(409, { error: { code: 'ErrorFolderExists', message: 'A folder with the specified name already exists.' } }))
    const r = await g.ordnerAnlegen(BASE, 'tok', 'Kunden', null, a.umg)
    assert.equal(r.ok, false)
    assert.equal(g.graphFehlerText(r), 'Einen Ordner mit diesem Namen gibt es dort bereits.')
  })
  test('löschen = nach „Gelöschte Elemente“ verschieben, nie ein DELETE', async () => {
    const a = attrappe(() => antwort(200, { id: ID(5) }))
    const r = await g.ordnerInPapierkorb(BASE, 'tok', ID(5), 'Kunden (gelöscht)', a.umg)
    assert.equal(r.ok, true)
    assert.deepEqual(a.aufrufe.map(x => [x.method, x.url, x.body]), [['POST', `${BASE}/mailFolders/${ID(5)}/move`, { destinationId: 'deleteditems' }]])
  })
  test('gleichnamiger Ordner im Papierkorb: erst umbenennen, dann verschieben', async () => {
    const a = attrappe((url, init, nr) => nr === 1 ? antwort(409, { error: { code: 'ErrorFolderExists' } }) : antwort(200, { id: ID(5) }))
    const r = await g.ordnerInPapierkorb(BASE, 'tok', ID(5), 'Kunden (gelöscht 11.12.2026 11.05)', a.umg)
    assert.equal(r.ok, true)
    assert.deepEqual(a.aufrufe.map(x => [x.method, x.url.replace(BASE, ''), x.body]), [
      ['POST', `/mailFolders/${ID(5)}/move`, { destinationId: 'deleteditems' }],
      ['PATCH', `/mailFolders/${ID(5)}`, { displayName: 'Kunden (gelöscht 11.12.2026 11.05)' }],
      ['POST', `/mailFolders/${ID(5)}/move`, { destinationId: 'deleteditems' }],
    ])
  })
  test('Standardordner: IDs je Art; ein fehlender Ordner (Archiv) fehlt einfach', async () => {
    const a = attrappe(url => {
      const art = /mailFolders\/([a-z]+)\?/.exec(url)[1]
      return art === 'archive' ? antwort(404, { error: { code: 'ErrorItemNotFound' } }) : antwort(200, { id: `id-${art}` })
    })
    const m = await g.standardOrdnerIds(BASE, 'tok', a.umg)
    assert.equal(m.get('id-inbox'), 'inbox')
    assert.equal(m.get('id-deleteditems'), 'deleteditems')
    assert.equal(m.size, o.STANDARD_ORDNER.length - 1)
    assert.ok(a.stand.max <= g.PARALLEL)
  })
})

describe('Routen und Oberfläche: Absicherung', () => {
  const routen = ['move', 'delete', 'flag', 'folders'].map(r => [r, quelle(`src/app/api/nachrichten/${r}/route.ts`)])
  test('jede schreibende Route: Zwei-Faktor, Lesebereich, Betrieb der Seite, Schreibsperre – und geprüfte IDs', () => {
    for (const [name, q] of routen) {
      for (const muss of ['pruefeZweiFaktor()', "leseKonflikt(membership, 'crm')", 'seitenBetriebKonflikt(tenantId)', 'schreibSperreKonflikt(membership)', 'postfachZugang(tenantId, user.id']) {
        assert.ok(q.includes(muss), `${name}: ${muss} fehlt`)
      }
      assert.ok(/idsAus\(|istGraphId\(/.test(q), `${name}: IDs werden nicht geprüft`)
    }
    assert.ok(routen.find(r => r[0] === 'move')[1].includes('istOrdnerZiel(destinationId)'))
  })
  test('gelöscht wird nie endgültig: kein DELETE gegen Graph, Nachrichten und Ordner gehen nach deleteditems', () => {
    const graph = quelle('src/lib/nachrichten/graph.ts')
    assert.ok(!/method:\s*'DELETE'/.test(graph), 'graph.ts darf kein DELETE an Graph senden')
    assert.ok(routen.find(r => r[0] === 'delete')[1].includes("verschiebeNachrichten(z.base, z.token, auswahl.ids, 'deleteditems')"))
    assert.ok(routen.find(r => r[0] === 'folders')[1].includes('ordnerInPapierkorb('))
  })
  test('Standardordner sind serverseitig vor Umbenennen und Löschen geschützt', () => {
    const q = routen.find(r => r[0] === 'folders')[1]
    assert.equal((q.match(/standardOrdnerIds\(z\.base, z\.token\)\)\.has\(body\.id\)/g) ?? []).length, 2)
  })
  test('Oberfläche: Rückfrage über den eigenen Dialog, Sammel-Löschen fragt nach, im Papierkorb kein Löschen', () => {
    const client = quelle('src/app/(dashboard)/nachrichten/NachrichtenClient.tsx')
    const leiste = quelle('src/app/(dashboard)/nachrichten/OrdnerLeiste.tsx')
    assert.ok(leiste.includes('await rueckfrage({') && client.includes('await rueckfrage({'))
    assert.ok(client.includes('{!istPapierkorb && ('))
    assert.ok(client.includes("stapelAnfrage('move'") && client.includes("stapelAnfrage('delete'") && client.includes("stapelAnfrage('flag'"))
    assert.ok(quelle('scripts/lesebereich-routen.json').includes('"nachrichten/flag": "crm"'))
  })
})
