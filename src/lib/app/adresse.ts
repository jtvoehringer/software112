// ── KAN-221 (10.12.2026): die öffentliche Adresse der App an EINER Stelle ───────────────────────────────────────
// Vorher stand „software112.icp-consultants.at“ an rund 30 Stellen fest im Code (Rückfallwerte für Einladung,
// Stripe-Rückkehr, SumUp, Newsletter, QR-Codes, Benachrichtigungen, M365-Routen, Hilfetexte). Mit dem Umzug auf die
// Produkt-Domain (software112.at mit Wildcard-Subdomains je Betrieb) ändert sich nur noch die Umgebung:
//   NEXT_PUBLIC_APP_URL                – Hauptadresse (Anmeldung, Mails, Rückwege)
//   NEXT_PUBLIC_S112_SUBDOMAIN_BASIS   – Basis der Betriebs-Subdomains (KAN-31)
//   S112_ALTE_BASIS                    – frühere Basis; ihre Seiten leiten dauerhaft (308) auf die neue weiter
//
// Isomorph und ohne @/-Importe (node:test, Proxy, Browser).

// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt (tsconfig ohne allowImportingTsExtensions)
import { hostOhnePort, hostUnterBasis, subdomainBasis } from '../tenant/subdomain.ts'

/** Rückfallwert, wenn NEXT_PUBLIC_APP_URL fehlt (lokale Entwicklung, Tests) – einzige feste Adresse im Code */
export const STANDARD_APP_URL = 'https://software112.icp-consultants.at'

const ohneSchraegstrich = (s: string) => s.trim().replace(/\/+$/, '')

/** Hauptadresse der App ohne Schrägstrich am Ende, z. B. „https://software112.at“ */
export function appUrl(wert: string | undefined = process.env.NEXT_PUBLIC_APP_URL ?? process.env.NEXT_PUBLIC_BASE_URL): string {
  return ohneSchraegstrich(wert || STANDARD_APP_URL)
}

/** Host der Hauptadresse (für Texte wie „Rufe software112.at auf“) */
export function appHost(wert?: string): string {
  try { return new URL(wert === undefined ? appUrl() : appUrl(wert)).host } catch { return new URL(STANDARD_APP_URL).host }
}

/** Hauptdomain für Rückwege fremder Dienste (Umleitungs-URIs in Entra, Stripe-Webhook): die Basis der Subdomains,
 *  ohne Basis die Hauptadresse – dieselbe Ableitung wie rueckwegUrsprung() für Anfragen unter der Basis */
export function hauptUrl(basis: string = subdomainBasis(), haupt: string = appUrl()): string {
  return basis ? `https://${basis}` : haupt
}

/** Adresse eines Betriebs: seine Subdomain unter der Basis, sonst die Hauptadresse */
export function betriebUrl(subdomain: string | null | undefined, basis: string = subdomainBasis(), haupt: string = appUrl()): string {
  if (basis && subdomain) return `https://${subdomain}.${basis}`
  return haupt
}

/** Ursprung für Rückwege fremder Dienste (Microsoft-Anmeldung, Graph-Webhook): unter der Basis IMMER die Hauptdomain –
 *  Entra kennt keine Wildcard-Umleitungs-URIs, je Betrieb wäre sonst eine eigene URI nötig. Außerhalb der Basis
 *  (localhost, Vercel-Preview, Funktion aus) der Host der Anfrage wie bisher. */
export function rueckwegUrsprung(host: string | null | undefined, proto: string | null | undefined, basis: string = subdomainBasis(), haupt: string = appUrl()): string {
  if (hostUnterBasis(host, basis)) return `https://${basis}`
  const h = (host ?? '').trim()
  if (!h) return haupt
  return `${proto || 'https'}://${h}`
}

/** Ursprung für den Rücksprung des BENUTZERS in die App (Stripe-Kundenportal, SumUp-Zahlseite): unter der Basis der
 *  Host der Anfrage – also die Subdomain des Betriebs, auf der Hauptdomain gälte der Betrieb aus dem Cookie.
 *  Außerhalb der Basis die Hauptadresse wie bisher (kein fremder Host aus dem Host-Header). */
export function rueckkehrUrsprung(host: string | null | undefined, basis: string = subdomainBasis(), haupt: string = appUrl()): string {
  return hostUnterBasis(host, basis) ? `https://${hostOhnePort(host)}` : haupt
}

/** Cookie-Domain für Werte, die den Sprung Subdomain → Hauptdomain überleben müssen (Einmal-Wert der Microsoft-Anmeldung) */
export function rueckwegCookieDomain(host: string | null | undefined, basis: string = subdomainBasis()): string | undefined {
  return hostUnterBasis(host, basis) ? basis : undefined
}

/** Frühere Basis aus der Umgebung (klein, ohne Punkt am Rand); leer = keine Weiterleitung */
export function alteBasis(wert: string | undefined = process.env.S112_ALTE_BASIS): string {
  return (wert ?? '').trim().toLowerCase().replace(/^\.+|\.+$/g, '')
}

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/** Ziel der dauerhaften Weiterleitung von der früheren Basis auf die neue – oder null (anderer Host, Funktion aus).
 *  alt → neu, <sub>.alt → <sub>.neu; Pfad und Abfrage bleiben. Nur ein Label vor der Basis, nichts Verschachteltes. */
export function alteAdresseZiel(host: string | null | undefined, pfadMitAbfrage: string, alt: string = alteBasis(), neu: string = subdomainBasis()): string | null {
  if (!alt || !neu || alt === neu) return null
  // die neue Basis darf nicht unter der alten liegen (und umgekehrt) – sonst Schleife
  if (neu.endsWith(`.${alt}`) || alt.endsWith(`.${neu}`)) return null
  const h = hostOhnePort(host)
  const pfad = pfadMitAbfrage.startsWith('/') && !pfadMitAbfrage.startsWith('//') ? pfadMitAbfrage : '/'
  if (h === alt) return `https://${neu}${pfad}`
  if (!h.endsWith(`.${alt}`)) return null
  const teil = h.slice(0, -(alt.length + 1))
  if (!LABEL.test(teil)) return null
  return `https://${teil}.${neu}${pfad}`
}
