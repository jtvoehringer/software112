// ── Marke und Anbieter von software:112 (10.12.2026) ─────────────────────────────────────────────────────────────
//
// Öffentliche Marke ist „Hohenstein Partner Solutions“ (so auch im Stripe-Konto als öffentlicher Name). Die Gesellschaft
// heißt rechtlich bis zur Eintragung der Umbenennung im Firmenbuch weiterhin „Hohenstein Consulting OG“ – Impressum,
// Datenschutzerklärung und AGB-Seite nennen deshalb ANBIETER.name. Nach der Eintragung („Hohenstein Partner OG“) nur
// hier umstellen (die PDF der Vertragsunterlagen bleibt, bis eine neue Fassung in lib/vertrag/fassung.ts kommt).
// Isomorph, ohne @/-Importe (node:test).

/** Öffentliche Marke, z. B. im Fuß der Anwendung und als Absender von Hinweisen */
export const MARKE = 'Hohenstein Partner Solutions'

/** Wortmarke in Kleinschreibung wie im Logo (hohenstein / partner solutions) */
export const MARKE_WORT = { oben: 'hohenstein', unten: 'partner solutions' } as const

/** Rechtlicher Anbieter (Impressum, Datenschutz, AGB) – Stand Firmenbuch */
export const ANBIETER = {
  name: 'Hohenstein Consulting OG',
  /** Zusatz bis zur Eintragung (Entscheidung Jörgen 10.12.2026); danach name umstellen und den Zusatz leeren */
  namensZusatz: 'Umbenennung in Hohenstein Partner OG beantragt',
  adresse: 'Jubiläumsstraße 43, 2352 Gumpoldskirchen, Österreich',
  email: 'office@hohenstein-partner.at',
  firmenbuch: 'FN 582923 s',
  gericht: 'Landesgericht Wiener Neustadt',
  uid: 'ATU78564457',
} as const

/** Firmenname mit Zusatz für Impressum, Datenschutz und AGB: „Hohenstein Consulting OG (Umbenennung …)“ */
export const ANBIETER_VOLL = ANBIETER.namensZusatz ? `${ANBIETER.name} (${ANBIETER.namensZusatz})` : ANBIETER.name

/** Satz im Fuß: „software:112 ist ein Produkt von Hohenstein Partner Solutions“ */
export const PRODUKT_VON = `software:112 ist ein Produkt von ${MARKE}`
