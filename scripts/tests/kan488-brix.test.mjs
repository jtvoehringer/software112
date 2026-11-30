// KAN-488 (30.11.2026): Brix als dritte gemessene Einheit des Mostgewichts – Rechenkern und Migrationen.
// Entscheidung Jörgen 30.11.2026 (Ticket-Kommentar, Variante D): °KMW = 0,85 × Brix nach Weingesetz 2009 § 2 Abs. 1 Z 7
// (20 °Bx = 17 °KMW), auf 0,01 abgerundet; °Oe folgt daraus wie bei jeder °KMW-Messung (BKI-Formel). Die zuerst umgesetzte
// Formel °Oe = 4,25 × Brix (kan488a/kan488b) ist mit kan488c ersetzt. Die Brix-Spalte trägt nur Messwerte.
// Gleichlauf mit der Datenbank: dieselben Prüfsummen wie DB-Test 99_brix (s112_kmw_aus_brix, s112_brix_aus_kmw).
//
// Aufruf:  npm run -s test:csv
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BRIX_MAX, BRIX_STELLEN, BRIX_ZEICHEN, KMW_JE_BRIX, KMW_MAX, OECHSLE_MAX, ausBrix, ausMessung, brixAusKmw, formatBrix, kmwAusBrix, parseBrix,
} from '../../src/lib/wein/mostgewicht.ts'

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const quelle = p => readFileSync(path.join(WURZEL, p), 'utf8').replace(/\r\n/g, '\n')
function migration(name) {
  const dir = path.join(WURZEL, 'supabase', 'migrations')
  const datei = readdirSync(dir).find(d => d.endsWith(`_${name}.sql`))
  if (datei) return quelle(path.join('supabase', 'migrations', datei))
  const entwurf = path.join('supabase', 'entwurf', `${name}.sql`)
  assert.ok(existsSync(path.join(WURZEL, entwurf)), `Migration ${name} fehlt in supabase/migrations`)
  return quelle(entwurf)
}
const md5 = t => createHash('md5').update(t, 'utf8').digest('hex')

describe('KAN-488: Umrechnung Brix ↔ °KMW ↔ °Oe', () => {
  test('°KMW = 0,85 × Brix, auf 0,01 abgerundet; °Oe daraus wie bei einer °KMW-Messung', () => {
    assert.equal(KMW_JE_BRIX, 0.85)
    assert.equal(BRIX_MAX, 70)
    assert.deepEqual(ausBrix(20), { brix: 20, kmw: 17, oechsle: 83.5 })           // Weingesetz: 20 °Bx = 17 °KMW
    assert.deepEqual(ausBrix(20.5), { brix: 20.5, kmw: 17.42, oechsle: 85.8 })    // 17,425 → 17,42 (abgerundet)
    assert.deepEqual(ausBrix(0.1), { brix: 0.1, kmw: 0.08, oechsle: 0.4 })        // 0,085 → 0,08
    assert.deepEqual(ausBrix(70), { brix: 70, kmw: 59.5, oechsle: 348 })
    assert.deepEqual(ausBrix(0), { brix: 0, kmw: 0, oechsle: 0 })
    assert.equal(ausBrix(null), null)
    assert.equal(ausBrix(undefined), null)
    // dasselbe °Oe wie eine °KMW-Messung mit demselben °KMW – die Stufe hängt nur an °KMW
    for (const b of [14.5, 17, 19.9, 20, 21.2, 25, 30]) assert.equal(ausBrix(b).oechsle, ausMessung(ausBrix(b).kmw, 'kmw').oechsle, String(b))
  })
  test('abgerundet heißt: nie über eine Stufenschwelle – die Schwellen liegen genau auf dem Brix-Raster oder darunter', () => {
    // 14 / 15 / 17 / 19 / 21 / 25 / 30 °KMW: der kleinste Brix-Wert, der die Schwelle erreicht
    const erste = s => { for (let t = 0; t <= BRIX_MAX * 10; t++) if (ausBrix(t / 10).kmw >= s) return t / 10 }
    assert.deepEqual([14, 15, 17, 19, 21, 25, 30].map(erste), [16.5, 17.7, 20, 22.4, 24.8, 29.5, 35.3])
    for (let t = 0; t <= BRIX_MAX * 10; t++) assert.ok(ausBrix(t / 10).kmw <= t * 0.085 + 1e-9, String(t / 10))
  })
  test('Brix aus °KMW (umgerechnet): °KMW ÷ 0,85 auf 0,1', () => {
    assert.equal(brixAusKmw(17), 20)
    assert.equal(brixAusKmw(17.4), 20.5)      // 20,47 → 20,5
    assert.equal(brixAusKmw(0), 0)
    assert.equal(brixAusKmw(60), 70.6)
    assert.equal(kmwAusBrix(17), 14.45)
  })
  test('ein Brix-Messwert lässt sich aus seinem °KMW exakt zurückrechnen (0–70 °Bx)', () => {
    for (let t = 0; t <= BRIX_MAX * 10; t++) {
      const m = ausBrix(t / 10)
      assert.equal(brixAusKmw(m.kmw), t / 10, String(t / 10))
      assert.ok(m.kmw <= KMW_MAX && m.oechsle <= OECHSLE_MAX)
    }
  })
  test('Gleichlauf mit der Datenbank: Prüfsummen wie in SQL (DB-Test 99_brix)', () => {
    // md5(string_agg(brix::numeric(4,1) || ';' || s112_kmw_aus_brix(brix)::numeric(5,2) || ';' || s112_oechsle_aus_kmw(…)::numeric(5,1) || E'\n')) – 0,0 bis 70,0
    let a = ''
    for (let n = 0; n <= 700; n++) { const x = ausBrix(n / 10); a += `${x.brix.toFixed(1)};${x.kmw.toFixed(2)};${x.oechsle.toFixed(1)}\n` }
    assert.equal(md5(a), '172ddc4ca79148913f31a3d063e10a93')
    // md5(string_agg(kmw::numeric(5,2) || ';' || s112_brix_aus_kmw(kmw)::numeric(4,1) || E'\n')) – 0,00 bis 60,00
    let b = ''
    for (let n = 0; n <= 6000; n++) b += `${(n / 100).toFixed(2)};${brixAusKmw(n / 100).toFixed(1)}\n`
    assert.equal(md5(b), '8b899ab4798218e10865e0ecea1c25df')
  })
  test('ungültige Werte werfen – nie still eine Zahl', () => {
    for (const w of [-0.1, 70.1, 80, NaN, Infinity, '20']) assert.throws(() => ausBrix(w), RangeError, String(w))
    assert.throws(() => kmwAusBrix(-1), RangeError)
    assert.throws(() => brixAusKmw(NaN), RangeError)
    assert.deepEqual(ausBrix(70.04), { brix: 70, kmw: 59.5, oechsle: 348 }, 'gerundet 70,0 liegt im Bereich')
  })
})

describe('KAN-488: Eingabe und Anzeige', () => {
  test('Komma oder Punkt, höchstens eine Nachkommastelle, 0–70 °Bx', () => {
    assert.equal(BRIX_STELLEN, 1)
    assert.equal(BRIX_ZEICHEN, '°Bx')
    assert.deepEqual(parseBrix('20,5'), { ok: true, wert: 20.5 })
    assert.deepEqual(parseBrix('20.50'), { ok: true, wert: 20.5 })
    assert.deepEqual(parseBrix(' 70 '), { ok: true, wert: 70 })
    assert.deepEqual(parseBrix(''), { ok: true, wert: null })
    assert.deepEqual(parseBrix(null), { ok: true, wert: null })
    assert.match(parseBrix('20,55').fehler, /höchstens einer Nachkommastelle/)
    assert.match(parseBrix('70,1').fehler, /zwischen 0 und 70 °Bx/)
    assert.match(parseBrix('-3').fehler, /nicht negativ/)
    for (const t of ['abc', '1e2', '20 Bx', ',', '2,0,1']) assert.match(parseBrix(t).fehler, /als Zahl in °Bx/, t)
  })
  test('Anzeige mit genau einer Nachkommastelle und Dezimalkomma', () => {
    assert.equal(formatBrix(20), '20,0')
    assert.equal(formatBrix(19.55), '19,6')
  })
})

describe('KAN-488: Migration kan488c – Umrechnung nach Weingesetz', () => {
  const sql = migration('kan488c_brix_weingesetz')
  const code = sql.replace(/^\s*--.*$/gm, '')
  test('Umrechnung in SQL wie im Rechenkern; nicht für PUBLIC/anon; die alte Formel entfällt', () => {
    assert.ok(sql.includes('THEN trunc(round(p_brix, 1) * 0.85, 2)'))
    assert.ok(sql.includes('THEN round(round(p_kmw, 2) / 0.85, 1)'))
    for (const f of ['s112_kmw_aus_brix', 's112_brix_aus_kmw']) {
      assert.ok(sql.includes(`REVOKE EXECUTE ON FUNCTION public.${f}(numeric) FROM PUBLIC, anon;`), f)
      assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${f}(numeric) TO authenticated, service_role;`), f)
    }
    assert.ok(sql.includes('DROP FUNCTION public.s112_oechsle_aus_brix(numeric);'))
    assert.ok(sql.includes('DROP FUNCTION public.s112_brix_aus_oechsle(numeric);'))
    const fn = code.slice(code.indexOf('CREATE OR REPLACE FUNCTION public.s112_mostgewicht_abgleichen()'), code.indexOf('DROP FUNCTION'))
    assert.doesNotMatch(fn, /s112_oechsle_aus_brix|s112_brix_aus_oechsle/, 'der Abgleich verwendet die alte Formel nicht mehr')
  })
  test('bricht ab, wenn schon Brix-Zeilen da sind – nie Werte nach der alten Formel stehen lassen; sonst keine Datenänderung', () => {
    assert.ok(sql.includes("'SELECT count(*) FROM public.%I WHERE mostgewicht_einheit = ''brix'' OR brix IS NOT NULL'"))
    assert.match(sql, /RAISE EXCEPTION 'KAN-488: % Zeile\(n\) mit Brix in %/)
    assert.doesNotMatch(code, /\b(UPDATE|DELETE FROM|INSERT INTO) public\./)
    assert.doesNotMatch(code, /CREATE TRIGGER|DROP TRIGGER/)
  })
  test('Bereich 0–70 °Bx an den 8 Tabellen; Abgleich: Brix → °KMW → °Oe, Brix-Wert aus °KMW', () => {
    assert.ok(sql.includes("CHECK (brix IS NULL OR (mostgewicht_einheit = ''brix'' AND brix >= 0 AND brix <= 70))"))
    assert.ok(sql.includes('v_kmw := CASE WHEN v_bx BETWEEN 0 AND 70 THEN public.s112_kmw_aus_brix(v_bx) END;'))
    assert.ok(sql.includes('v_oe  := CASE WHEN v_kmw IS NOT NULL THEN public.s112_oechsle_aus_kmw(v_kmw) END;'))
    assert.equal(sql.split('v_bx := public.s112_brix_aus_kmw(v_kmw);').length - 1, 2, 'geändertes °KMW und Kopie ohne Messwert')
    assert.doesNotMatch(sql, /SECURITY DEFINER/, 'läuft mit den Rechten des Schreibenden wie bisher')
  })
})

describe('KAN-488: Migration kan488a – Spalten, CHECKs, Trigger (Formel seit kan488c ersetzt)', () => {
  const sql = migration('kan488a_brix')
  test('Einheit brix in allen 12 CHECKs, Brix-Spalte mit Bereich an den 8 Tabellen mit Abgleich', () => {
    assert.ok(sql.includes("IF v_n <> 12 THEN"))
    const tabellen = ['ernte_parzellen', 'pressung_weingaerten', 'pressungen', 'reifemessungen', 'traubenverkauf', 'weinanalysen', 'weinausbau', 'zukauf_posten']
    assert.ok(sql.includes(`FOREACH t IN ARRAY ARRAY[${tabellen.map(t => `'${t}'`).join(', ')}] LOOP`))
    const schema = JSON.parse(quelle('scripts/schema.json'))
    for (const t of tabellen) assert.ok(schema[t].includes('brix'), `scripts/schema.json: ${t}.brix`)
  })
  test('Trigger mit der Brix-Spalte; kein Nachrechnen des Bestands', () => {
    assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /\bUPDATE public\.\w+ SET brix\b/, 'der Bestand wird nicht angefasst')
    assert.ok(sql.includes("mostgewicht_einheit, brix ON public.%I"))
  })
})
