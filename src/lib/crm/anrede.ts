// Anrede eines Kontakts – KAN-491 (07.12.2026)
//
// Entscheidungen Jörgen (07.12.2026): männlich/weiblich reicht (kein Gendern); per Sie „Sehr geehrter Herr … / Sehr
// geehrte Frau …“, per Du das Feld „Anrede“ (z. B. „Lieber Robert“), sonst „Lieber/Liebe Vorname“. Es gibt KEINE
// Ersatzanrede („Guten Tag …“ ist ausgeschlossen): Steht das Geschlecht nicht fest, hat der Kontakt keine Anrede und
// wird zur Überarbeitung vorgelegt (Filter „Anrede fehlt“ in der Kontaktliste, Hinweis im Morgenbericht).
// Das Geschlecht wird nur vorbelegt, wenn der Vorname eindeutig ist – die Listen unten enthalten bewusst keine Namen,
// die je nach Land oder Person beides sein können (Andrea, Nicola, Kim, Sascha, Toni, Simone, Gabriele, Jan, Robin …).
// Isomorph und ohne '@/'-Importe (Formular, Server Action, node:test).

export type Geschlecht = 'm' | 'w'

export const GESCHLECHT_OPTS: readonly { value: Geschlecht; label: string }[] = [
  { value: 'm', label: 'Herr' },
  { value: 'w', label: 'Frau' },
]

/** Höchstlänge des Feldes „Anrede“ (CHECK kontakte_anrede_laenge) */
export const ANREDE_MAX = 80

const MAENNLICH = `
adam adolf adrian albert albin alexander alfons alfred alois anton armin arno arnold arthur august axel
bastian ben benedikt benjamin bernd bernhard bert berthold bjoern bodo boris bruno burkhard
carl carsten christian christof christoph christopher claus clemens constantin cornelius
daniel david dennis detlef dieter dietmar dietrich dirk dominik
eberhard eckhard edgar edmund eduard edwin egon elias elmar emanuel emil engelbert erhard eric erich erik ernst erwin eugen ewald
fabian felix ferdinand florian frank franz frederik fridolin friedrich fritz
georg gerald gerd gerhard gernot gert gottfried gregor guenter guenther guido gunter gunther gustav
hannes hans harald hartmut heiko heinrich heinz helmut helmuth henrik herbert hermann herwig holger horst hubert hugo
ingo jakob jens joachim jochen joerg joergen johann johannes jonas jonathan josef joseph juergen julian julius
karl karlheinz kaspar kevin klaus klemens konrad konstantin kurt
lars laurenz leander leo leon leonhard leopold lorenz lothar ludwig lukas lutz
manfred manuel marc marcel marco marcus mario marius markus martin mathias matthias max maximilian michael moritz
niklas nikolaus norbert olaf oliver oskar oswald otmar othmar otto
pascal patrick paul peter philipp philip rainer ralf ralph raphael reinhard reinhold richard robert roland rolf roman rudolf rupert
samuel sebastian siegfried sigmund simon stefan steffen stephan sven
theodor thomas thorsten tim timo tobias torsten udo ulrich uwe
valentin viktor vinzenz volker walter werner wilfried wilhelm willi willibald wolfgang wolfram xaver
andreas andre anthony antonio brian bryan carlos charles charlie colin craig darren dave dean derek diego donald douglas duncan
edward enrico ethan fernando francesco francisco frederic gary geoffrey george giovanni giuseppe gordon graham greg gregory
harry henry howard ian ivan jack jacques james jason jeffrey jeremy jerome joao joe joel john jon jorge jose juan justin
keith kenneth laurent lorenzo louis luigi luis malcolm mark matteo matthew maurice miguel mike neil nicolas nigel
pablo paolo pedro pierre rafael raymond ricardo roberto rodrigo roger ronald russell ryan scott sean sergio stephen steve steven stuart
terence thierry timothy trevor victor vincent wayne william xavier yves
istvan janos laszlo zoltan gabor tamas attila ferenc jiri pavel petr tomas vaclav zdenek milan miroslav jaroslav
marek piotr pawel krzysztof tomasz andrzej wojciech dragan goran zoran marko darko igor oleg sergej wladimir vladimir dimitri
mehmet mustafa ahmet ali hasan hussein mohammed mohamed muhammad ibrahim omar yusuf
aaron achim adriaan adriano adrien alan alban alberto albrecht aldo aleksandar aleksandr alessandro alexey alfredo aloys
alwin ambrosius andor andras andrei andrej andrew andrey arne arnulf arpad artur arun bart benedetto benno
bernard bernulf bill billy bogdan borislav brad bram branislav bruce calvin carlheinz carlo cesare christophe claudio
claudius cliff clinton csaba csongor damian damien damir dan dariusz darrel davor denis deryck dierk diethard
dimitar dimitry dino dmytro domenico dominic don dorian doug dustin eberhardt eckhardt ed eddy edi edouard
ekkehard elio elmer emilio emmanuel emmerich ennio enno enzo erkan ernest erwann eugene eyvind fabio filippo
finn flavio florent franco francois franklin fred frederick fredi gabe gabriel ganesh georgi gerard gerfried gerhart
gerold geza gianni giorgio giorgos goswin gregg grigory grzegorz gunnar guntram gustaaf guy hanns hansgeorg hansi
hansjoerg hansruedi hardy harold harro hartmuth heimo hein heiner heino hellmut helwig henk henning henri heribert
herman herward hideo hidetoshi hiroshi hubertus ilija ingomar jacek jagdish janusz jaroslaw jasper jef jeff jeffery
jeremias jerry jerzy jim joey johan josh jost juerg juha jukka julio jure karel karim karoly
karsten kazuyoshi kelvin kenji kenny khaled kirill kirk knut ladislaus lawrence lennart leonard leonidas lester leszek
levi liam lubos lucas ludovic luitpold lukasz luke maarten magnus marcin marinus mariusz martino mateusz matt
matthieu matthijs mattias maxim meinhard meinrad melvyn michal michel mikhail milton mircea mirko nelson nick nikolas
nils noah ole olivier ortwin osamu oswin patrik pepe per petrus phil philippe radu rafal raimund
rajeev rakesh randolf rasmus raymund reimar reimund reiner reinier rene rick rigobert rinaldo ron ronny rudi
rudy ruediger rufus ryszard salvatore samir sandro sanjay satoshi saturnin sebastien sepp serge sergey severin severino
shawn sieghard siegmund sigfried sigurd silvan silvester soenke spencer stan stepan stephane stylianos swen takashi tatsuo
ted theo theodore thilo thore tibor till tilo tino todd tolga tom tomislav tommaso tommy tony
toshiyuki tsuyoshi tyler ueli uldis ulf urs vasyl veit vikram vito vitus vladislav vojtech waldemar walther
wendelin wieslaw wilfred will willem willy winfried wladislaw wlodzimierz wolf wulf yohan yoshio yuri yutaka zbigniew
zenon zivojin zsolt
`

const WEIBLICH = `
adelheid agnes alexandra alice alina amelie angela angelika anita anja anke anna annemarie annette antonia astrid
barbara beate beatrix bettina bianca birgit brigitta brigitte britta
carina carmen carola caroline cathrin charlotte christa christiane christina christine claudia clara cornelia
dagmar daniela diana doris dorothea edith elfriede elisabeth elke ella ellen elsa else emilia emma erika erna esther eva evelyn
franziska frieda friederike gabriela gerda gerlinde gertrud gertrude gisela gudrun
hanna hannah hannelore hedwig heidemarie heidi heike helene helga henriette hermine hilde hildegard
ida ilona ilse ina ines inge ingeborg ingrid irene iris irmgard isabel isabella isabelle
jacqueline jana jasmin jennifer jessica johanna josefine judith julia juliane jutta
karin karolina katharina kathrin katja katrin kerstin klara kristina
larissa laura lea lena leonie liane lieselotte lina linda lisa lotte luise lydia
magdalena maja manuela margarete margarethe margit margot margret maria marianne marie marina marion marlene marlies martha martina mathilde melanie michaela miriam monika
nadine nadja natalie natascha nicole nina nora olga ottilie
patricia paula petra pia ramona rebecca regina renate rita rosa rosemarie roswitha ruth
sabine sabrina sandra sara sarah silke silvia sonja sophia sophie stefanie stephanie susanne svenja sylvia
tamara tanja theresa therese theresia tina ulla ulrike ursula ute
valentina valerie vanessa vera verena veronika victoria viktoria viola waltraud wilma yvonne
abigail alison amanda amy ann anne beatrice bridget catherine celine chantal chloe clare claire
deborah denise diane donna dorothy eileen eleanor elena elizabeth emily fiona florence frances francesca
gillian giulia grace helen irina jane janet jeanne joanna josephine joyce julie karen kate katherine kathleen
laetitia louise lucia lucy lynn madeleine margaret marguerite mary maureen megan melissa michelle monique nancy natalia
olivia pamela paola pauline rachel rosalind rose sally samantha sharon sheila shirley sofia susan sylvie teresa tracy
veronica virginie wendy zoe
agnieszka aleksandra ewa katarzyna malgorzata magda zofia jelena svetlana tatjana ludmila olena oksana
eszter zsuzsanna ildiko katalin erzsebet jitka hana ivana lenka zuzana petra
ayse fatma emine hatice zeynep elif fatima aisha leila
abelina adele adeline aileen akiko aldona alessandra alexandria anca aneliese anett anette angelina anissa annabella anneliese
anni annie annika anny antje audrey aurelia aurelie ava aylin baerbel bea belinda bernadette berta betty
beverley beverly brenda brunhilde cajsa carla carlota carmelita carolin carolina carrie cassandra catherina cathy catrin cecile
cecilia chiara christel christl christy cindy constanza corina cosima cristina cynthia daisy daria darya dilek dora
doreen dorli dorothee edelgard edeltraud edit edna eleni eleonore elfi elin elizabeta ellena elvira elyse emilie
emmi enikoe erica erin ernestine evangeline evelin eveline evelyne fanny faye felicia felicitas filomena florentine francoise
franka gabi gabriella gaby galina genowefa georgeta georgia gerta gerti gertraud gilda gina giuliana gloria grazyna
grete greti gundi gunilla hadwig heather heide helena hella helma herma herta hertha hilda ilka ilze
inger irena irma irmi irmingard irmtraud isabell isolde ivona ivy izabela jacklyn jade janice janina janine
jaqueline jasmine jeanette jeannette jeannie jenny joelle jolanta judit juliana juliette june kara karina karla karyn
katarina kathi kendra kimberly kirsten kirstin kitty klaudia krista kristen kristin krystina krystyna ksenia laureen leena
liana lilli lorena ludmilla luzia madeline magdalene maggie mandy margaretha margarita margreth mariella marietta marija marilen
maryna maya melisa melitta mia mila milica mina mirela mirijam mirjam mirka monica natalija nathalie norma
pascaline patrizia pavla phyllis piroska prisca regine rena renata renee ricarda richarda romana rosana rosemary sabina
sandrine sanela sayumi shirin sibylle sieglinde siegrid sigrid sigrun silja silvie silvija siobhan sissi sissy sonia
soraya steffi susanna susi sybille szilvia tara thekla theres tineke traude trixie tzvetana ulrica ursi uschi
uta violet visnja wakako wera yana yasmin zita zsuzsanne zumreta
`

/** Kleinbuchstaben, Akzente weg, ß → ss, ä/ö/ü → ae/oe/ue – „Jürgen“, „Jurgen“ und „Juergen“ gelten gleich */
function normal(s: string): string {
  return s.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
}

const liste = (text: string) => new Set(text.split(/\s+/).filter(Boolean))
const M = liste(MAENNLICH)
const W = liste(WEIBLICH)
// Schreibweisen ohne Umschreibung („jurgen“, „gunter“, „jorg“) auf die Listenform bringen
const OHNE_UMLAUT: Readonly<Record<string, string>> = {
  jurgen: 'juergen', jorg: 'joerg', jorgen: 'joergen', gunter: 'guenter', gunther: 'guenther', bjorn: 'bjoern',
}

/**
 * Geschlecht aus dem Vornamen – nur wenn der Name eindeutig ist, sonst null (nie raten).
 * Es zählt der erste Namensteil („Hans-Peter“ → Hans, „Anna Maria“ → Anna). Mehrere Personen („Hans & Maria“,
 * „Hans und Maria“, „Hans/Maria“, „Fam.“) und Initialen („J.“) ergeben null.
 */
export function geschlechtAusVorname(vorname: string | null | undefined): Geschlecht | null {
  const roh = (vorname ?? '').trim()
  if (!roh) return null
  if (/[&/+,;()]|\bund\b|\band\b|\bu\.|\bfam(?:ilie)?\b|\bfa\./i.test(roh)) return null
  const erster = normal(roh).split(/[\s-]+/)[0] ?? ''
  if (erster.length < 2 || erster.includes('.')) return null
  const name = OHNE_UMLAUT[erster] ?? erster
  const m = M.has(name), w = W.has(name)
  if (m === w) return null   // unbekannt – oder (Pflegefehler der Listen) in beiden: nicht eindeutig
  return m ? 'm' : 'w'
}

/** Wert der Auswahl „Herr/Frau“ aus Formular oder Datenbank: 'm' | 'w' | null; alles andere ist ungültig */
export function geschlechtAus(roh: unknown): { wert: Geschlecht | null; fehler: string | null } {
  if (roh == null || roh === '') return { wert: null, fehler: null }
  if (roh === 'm' || roh === 'w') return { wert: roh, fehler: null }
  return { wert: null, fehler: 'Bitte „Herr“ oder „Frau“ wählen.' }
}

/** Feld „Anrede“ (nur bei per Du): getrimmt, leer = null, höchstens ANREDE_MAX Zeichen */
export function anredeAusFormular(roh: unknown): { wert: string | null; fehler: string | null } {
  const t = typeof roh === 'string' ? roh.replace(/\s+/g, ' ').trim() : ''
  if (!t) return { wert: null, fehler: null }
  if (t.length > ANREDE_MAX) return { wert: null, fehler: `Die Anrede ist zu lang (höchstens ${ANREDE_MAX} Zeichen).` }
  return { wert: t, fehler: null }
}

export type AnredeTeile = {
  geschlecht?: string | null
  per_du?: boolean | null
  anrede?: string | null
  titel?: string | null
  vorname?: string | null
  nachname?: string | null
  sprache?: string | null
}

/** Sprache der Anrede (Spalte kontakte.sprache, Standard 'de') – Entscheidung Jörgen 07.12.2026: Englisch „Dear Mr/Ms …“ */
export type AnredeSprache = 'de' | 'en'
export const SPRACHE_OPTS: readonly { value: AnredeSprache; label: string }[] = [
  { value: 'de', label: 'Deutsch' },
  { value: 'en', label: 'Englisch' },
]

/** Wert der Auswahl „Sprache“ aus Formular oder Datenbank: leer bzw. unbekannt aus der Datenbank = Deutsch */
export function spracheAus(roh: unknown): { wert: AnredeSprache; fehler: string | null } {
  if (roh == null || roh === '' || roh === 'de') return { wert: 'de', fehler: null }
  if (roh === 'en') return { wert: 'en', fehler: null }
  return { wert: 'de', fehler: 'Bitte „Deutsch“ oder „Englisch“ wählen.' }
}

/**
 * Die Anrede, mit der ein Kontakt angeschrieben wird – oder null, wenn sie nicht feststeht (dann ist der Kontakt zu
 * überarbeiten; es gibt keine Ersatzanrede).
 *   per Du:  das Feld „Anrede“, wenn gefüllt („Lieber Robert“); sonst „Lieber/Liebe <erster Vorname>“
 *   per Sie: „Sehr geehrter Herr / Sehr geehrte Frau [Titel] Nachname“ – das Feld „Anrede“ zählt hier nicht
 *   Englisch (sprache = 'en'): per Du das Feld „Anrede“, sonst „Dear <Vorname>“; per Sie „Dear Mr/Ms [Titel] Nachname“
 */
export function anredeVon(k: AnredeTeile | null | undefined): string | null {
  if (!k) return null
  const g = k.geschlecht === 'm' || k.geschlecht === 'w' ? k.geschlecht : null
  if (k.sprache === 'en') {
    // Englisch: „Dear Robert“ braucht kein Geschlecht, „Dear Mr/Ms [Titel] Nachname“ schon
    if (k.per_du) {
      const eigene = (k.anrede ?? '').trim()
      if (eigene) return eigene
      const vorname = (k.vorname ?? '').trim()
      return vorname ? `Dear ${vorname}` : null
    }
    const nachname = (k.nachname ?? '').trim()
    if (!g || !nachname) return null
    const titel = (k.titel ?? '').trim()
    return `Dear ${g === 'm' ? 'Mr' : 'Ms'} ${titel ? `${titel} ` : ''}${nachname}`
  }
  if (k.per_du) {
    const eigene = (k.anrede ?? '').trim()
    if (eigene) return eigene
    const vorname = (k.vorname ?? '').trim()
    if (!g || !vorname) return null
    return `${g === 'm' ? 'Lieber' : 'Liebe'} ${vorname}`
  }
  const nachname = (k.nachname ?? '').trim()
  if (!g || !nachname) return null
  const titel = (k.titel ?? '').trim()
  return `${g === 'm' ? 'Sehr geehrter Herr' : 'Sehr geehrte Frau'} ${titel ? `${titel} ` : ''}${nachname}`
}

/** Zu überarbeiten: Die Anrede steht nicht fest */
export function anredeFehlt(k: AnredeTeile | null | undefined): boolean {
  return anredeVon(k) === null
}
