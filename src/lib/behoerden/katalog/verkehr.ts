// Katalog der Behördenmeldungen – Gruppe „Weinverkehr & Export“ (Transportbescheinigung (TBS), Prüfnummernantrag (PNA), DAC-Anträge, Weinexport/EMCS).
// Isomorph (auch in Client-Komponenten nutzbar). Je Eintrag: Schlüssel = id (URL /meldungen/<id>/csv).
// Zu jedem Eintrag gehört genau ein Eintrag in register/verkehr.ts (erzwingt der Typ MeldungenZu).
//
// Zugriff wie die jeweilige Seite: Transportbescheinigung, Prüfnummernantrag und die DAC-Liste
// sehen alle aktiven Mitglieder (die Seiten haben keinen weiteren Guard, Speichern verlangt
// Schreibrecht); Weinexport zusätzlich nur mit Modul „Weinexport“ (modul_export).

import { katalogGruppe } from '../typen'

export const KATALOG_VERKEHR = katalogGruppe('verkehr', {
  transportbescheinigung: {
    bereich: 'lager',   // KAN-455: Füllungen und Lager
    titel: 'Transportbescheinigung',
    behoerde: 'Bundeskellereiinspektion (BKI)',
    zugriff: 'mitglied',
    rechtsgrundlage: 'Weingesetz 2009 (Transportbescheinigung)',
    druckPfad: '/weinhandel/verkauf/[id]/transportbescheinigung',
    pflicht: true,
    beschreibung: 'Je Verkaufsposten eine Zeile je Weinposition mit Versender, Empfänger, Transportmittel, Menge, Art, Sorte, Jahrgang, Herkunft und Prüfnummer.',
  },
  transportbescheinigungen: {
    bereich: 'lager',   // KAN-455: Füllungen und Lager
    titel: 'Transportbescheinigungen eines Zeitraums',
    behoerde: 'Bundeskellereiinspektion (BKI)',
    zugriff: 'mitglied',
    rechtsgrundlage: 'Weingesetz 2009 (Transportbescheinigung)',
    druckPfad: '/weinhandel/transportbescheinigungen',
    beschreibung: 'Alle Verkäufe von–bis mit Tank-, Flaschen- oder Traubenpositionen, gleiche Spalten wie die einzelne Transportbescheinigung, mit Formularstand.',
  },
  pruefnummernantrag: {
    bereich: 'keller',   // KAN-455: Chargen und Prüfnummern
    titel: 'Antrag auf staatliche Prüfnummer',
    behoerde: 'Bundesamt für Weinbau (Prüfnummer)',
    zugriff: 'mitglied',
    rechtsgrundlage: '§ 25 Weingesetz 2009',
    druckPfad: '/dac/[id]/antrag',
    pflicht: true,
    beschreibung: 'Antragsangaben je DAC-Antrag, eine Zeile je Mostcharge (ohne Mostcharge eine Zeile).',
  },
  'dac-antraege': {
    bereich: 'keller',   // KAN-455: Chargen und Prüfnummern
    titel: 'DAC- und Prüfnummernanträge',
    behoerde: 'Bundesamt für Weinbau (Prüfnummer)',
    zugriff: 'mitglied',
    druckPfad: '/dac',
    beschreibung: 'Alle Anträge mit DAC-Region, Jahrgang, Rebsorte, Menge, Status, Einreichung, Prüfnummer und Bescheid.',
  },
  exportauftrag: {
    titel: 'Weinexport – Positionsliste zu den Begleitpapieren',
    behoerde: 'Zoll, Wirtschaftskammer (Ursprung)',
    zugriff: 'mitglied',
    modul: 'modul_export',
    druckPfad: '/weinexport/[id]',
    beschreibung: 'Anlage zu Begleitdokument, EUR.1, CMR und Ursprungszeugnis: je Position Bezeichnung, TARIC, Menge, Einheit, Liter, Wert, Ursprung, Bestimmungsland und EORI.',
  },
  // KAN-435 D1: ersetzt die nicht einreichbare e-AD-XML-Datei – Angaben zum Erfassen in EMCS, keine Übermittlung
  'emcs-datenblatt': {
    titel: 'Weinexport – EMCS-Datenblatt',
    behoerde: 'Zoll (EMCS-AT)',
    zugriff: 'mitglied',
    modul: 'modul_export',
    druckPfad: '/weinexport/[id]/emcs-datenblatt',
    beschreibung: 'Je Position Produktcode (Vorschlag), KN-Code, Liter, % vol, Gewichte und Packstücke samt Versender, Empfänger und Verkehrszweig – zum Erfassen in EMCS (kein amtliches Dokument, keine elektronische Übermittlung).',
  },
  // KAN-451 Teil B: Angaben nach Anhang V Abschnitt A – gültig nur mit MVV-Code bzw. ARC, sonst als Entwurf gekennzeichnet
  begleitdokument: {
    titel: 'Weinexport – Begleitdokument (VO (EU) 2018/273)',
    behoerde: 'Zoll (weinrechtliches Begleitdokument)',
    zugriff: 'mitglied',
    modul: 'modul_export',
    rechtsgrundlage: 'Art. 10 und Anhang V Delegierte Verordnung (EU) 2018/273',
    druckPfad: '/weinexport/[id]/begleitdokument',
    beschreibung: 'Je Position KN-Code, Bezeichnung, Jahrgang, Rebsorte, Prüfnummer, % vol, Behältnisse, Liter, Packstücke und Weinbauzone samt Bezugsnummer (MVV-Code bzw. ARC), Versender, Empfänger, Transportmittel, Beginn der Beförderung und Vermerken. Ohne Bezugsnummer ein Entwurf, kein gültiges Begleitdokument.',
  },
  // KAN-439: Rechnungen aus dem Exportauftrag mit innergemeinschaftlicher Lieferung, je UID des Erwerbers
  'zusammenfassende-meldung': {
    titel: 'Zusammenfassende Meldung (innergemeinschaftliche Lieferungen)',
    behoerde: 'Finanzamt (FinanzOnline)',
    zugriff: 'mitglied',
    modul: 'modul_export',
    rechtsgrundlage: 'Art. 21 UStG 1994 (Binnenmarktregelung)',
    druckPfad: '/weinexport/zusammenfassende-meldung',
    pflicht: true,
    bereich: 'ea',   // KAN-455 (Entscheidung Jörgen 19.11.2026): Meldung an das Finanzamt – Buchhaltung, nicht „Vertrieb“
    beschreibung: 'Je UID des Erwerbers die Summe der steuerfreien innergemeinschaftlichen Lieferungen im Meldezeitraum – zur Eingabe in FinanzOnline (keine elektronische Übermittlung).',
  },
  // KAN-492: Beilage zur Rückverrechnung der ARA-Lizenzentgelte – kg je Packstoff je Exportauftrag mit Nachweis
  'ara-verpackung': {
    titel: 'ARA – exportierte Verpackungsmengen',
    behoerde: 'Altstoff Recycling Austria (ARA) bzw. Lieferant der Verpackung',
    zugriff: 'mitglied',
    modul: 'modul_export',
    rechtsgrundlage: 'Verpackungsverordnung 2014 (Rückerstattung für exportierte Verpackungen)',
    druckPfad: '/weinexport/ara-verpackung',
    beschreibung: 'Je Exportauftrag mit Ausfuhr- bzw. Gelangensnachweis die exportierte Verpackung in kg je Packstoff (Glas, Karton, Kork, Aluminium, Kunststoff, Papier), Flaschen, Kartons, Richtwert nach ARA-Tarif und der Vermerk „gemeldet am“ – für einen frei wählbaren Zeitraum.',
  },
  exportauftraege: {
    titel: 'Weinexport – Aufträge mit Dokument- und EMCS-Status',
    behoerde: 'Zoll (EMCS-AT)',
    zugriff: 'mitglied',
    modul: 'modul_export',
    druckPfad: '/weinexport',
    beschreibung: 'Alle aktiven Exportaufträge mit Warenwert, Volumen, Status der Begleitpapiere (auch Phytosanitär), ARC-Nummer und EMCS-Status.',
  },
})
