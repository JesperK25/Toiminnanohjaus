// Every UI string of the employee app. Finnish only; no i18n library.
import type { IncidentType, VisitStatus } from '@kotiohjaus/shared';

export const fi = {
  appName: 'Kotiohjaus',
  loading: 'Ladataan…',
  retry: 'Yritä uudelleen',
  cancel: 'Peruuta',
  genericError: 'Jokin meni vikaan. Yritä uudelleen.',
  networkError: 'Ei verkkoyhteyttä. Yritä uudelleen, kun yhteys palaa.',
  notConfigured:
    'Sovellusta ei ole määritetty. Aja repositorion juuressa `npm run env:local` ja käynnistä sovellus uudelleen.',

  login: {
    title: 'Kirjaudu sisään',
    intro: 'Kirjaudu puhelinnumerolla. Saat kertakäyttöisen koodin tekstiviestillä.',
    phoneLabel: 'Puhelinnumero',
    phonePlaceholder: '+358 40 123 4567',
    sendCode: 'Lähetä koodi',
    codeLabel: 'Tekstiviestillä saatu koodi',
    codeSentTo: (phone: string) => `Koodi lähetettiin numeroon ${phone}.`,
    verify: 'Kirjaudu',
    changeNumber: 'Vaihda numero',
    invalidPhone: 'Tarkista puhelinnumero.',
    invalidCode: 'Koodissa on kuusi numeroa.',
    notAllowed: 'Tällä numerolla ei ole käyttöoikeutta. Ota yhteys esihenkilöösi.',
    wrongCode: 'Koodi on väärä tai vanhentunut. Pyydä uusi koodi.',
    demoHint: 'Demo: +44 7700 900003, koodi 123456. Kaikki tiedot ovat keksittyjä.',
  },

  access: {
    noAccessTitle: 'Ei käyttöoikeutta',
    noAccessBody: 'Tunnuksellasi ei ole käyttöoikeutta. Ota yhteys esihenkilöösi.',
    supervisorTitle: 'Käytä selainsovellusta',
    supervisorBody:
      'Tämä sovellus on kotihoidon työntekijöille. Esihenkilön työnjako ja ilmoitukset ovat selainsovelluksessa.',
    signOut: 'Kirjaudu ulos',
  },

  list: {
    title: 'Käynnit',
    today: 'Tänään',
    tomorrow: 'Huomenna',
    greeting: (name: string) => `Hei ${name}`,
    notPublished: 'Listaa ei ole vielä julkaistu.',
    noVisits: 'Sinulla ei ole käyntejä tälle päivälle.',
    count: (n: number) => (n === 1 ? '1 käynti' : `${n} käyntiä`),
    futureNote: 'Puhelinnumero, kulkuohjeet ja kirjaukset näkyvät käyntipäivänä.',
    futureVisit: 'Käynti',
    minutes: (n: number) => `${n} min`,
    announcements: 'Tiedotteet',
    team: 'Toisten hoitajien käynnit',
    outboxWaiting: (n: number) =>
      n === 1 ? '1 kirjaus odottaa lähetystä.' : `${n} kirjausta odottaa lähetystä.`,
    outboxFailed: (n: number) =>
      n === 1 ? '1 kirjausta ei voitu tallentaa.' : `${n} kirjausta ei voitu tallentaa.`,
    outboxFailedHint: 'Kerro asiasta esihenkilöllesi ja kirjaa käynti uudelleen.',
    outboxDiscard: 'Poista',
    sendNow: 'Lähetä nyt',
  },

  status: {
    planned: 'Tulossa',
    in_progress: 'Käynnissä',
    done: 'Tehty',
    cancelled: 'Peruttu',
    missed: 'Toteutumatta',
  } satisfies Record<VisitStatus, string>,

  visit: {
    title: 'Käynti',
    window: 'Aikaikkuna',
    duration: 'Kesto',
    address: 'Osoite',
    openMap: 'Avaa kartassa',
    call: 'Soita asiakkaalle',
    instructions: 'Ohjeet',
    noInstructions: 'Käynnille ei ole kirjattu ohjeita.',
    tasks: 'Tehtävät',
    importantNotes: 'Tärkeät huomiot',
    accessInstructions: 'Kulkuohje',
    recentDocumentation: 'Kirjaukset (7 päivää)',
    noDocumentation: 'Ei kirjauksia viimeisen viikon ajalta.',
    correction: 'Korjaus',
    start: 'Aloita käynti',
    end: 'Päätä käynti',
    document: 'Kirjaa käynti',
    documentAgain: 'Lisää kirjaus',
    reportIncident: 'Ilmoita poikkeama',
    started: (time: string) => `Aloitettu klo ${time}`,
    ended: (time: string) => `Päätetty klo ${time}`,
    cancelledNote: 'Tämä käynti on peruttu.',
    changed: 'Käyntiä on muutettu. Tiedot päivitettiin, yritä uudelleen.',
    notToday: 'Käynnin voi aloittaa vasta käyntipäivänä.',
    notFound: 'Käyntiä ei löytynyt. Se on ehkä siirretty toiselle työntekijälle.',
    futureNote: 'Puhelinnumero, kulkuohjeet ja kirjaukset näkyvät käyntipäivänä.',
    endConfirmTitle: 'Päätetäänkö käynti?',
    endConfirmBody: 'Voit kirjata käynnin myös päättämisen jälkeen.',
  },

  document: {
    title: 'Kirjaus',
    bodyLabel: 'Mitä käynnillä tehtiin ja havaittiin?',
    bodyPlaceholder: 'Kirjoita kirjaus…',
    tasks: 'Tehdyt tehtävät',
    save: 'Tallenna kirjaus',
    draftSaved: 'Luonnos tallennettu puhelimeen',
    empty: 'Kirjoita kirjaus ennen tallennusta.',
    tooLong: 'Kirjaus on liian pitkä.',
    saved: 'Kirjaus tallennettu.',
    queued: 'Ei yhteyttä. Kirjaus lähetetään automaattisesti, kun yhteys palaa.',
    refused: 'Kirjausta ei voitu tallentaa. Katso käyntilistan ilmoitus.',
    immutableNote:
      'Tallennettua kirjausta ei voi muokata. Virheen voi korjata uudella kirjauksella.',
  },

  incident: {
    title: 'Poikkeama',
    intro: 'Esihenkilö saa ilmoituksen heti.',
    type: {
      no_answer: 'Asiakas ei avaa ovea',
      need_help: 'Tarvitsen apua',
      other: 'Muu poikkeama',
    } satisfies Record<IncidentType, string>,
    messageLabel: 'Lisätiedot (valinnainen)',
    send: 'Lähetä ilmoitus',
    sent: 'Ilmoitus lähetetty esihenkilölle.',
    chooseType: 'Valitse poikkeaman tyyppi.',
    tooLong: 'Lisätiedot ovat liian pitkät.',
    emergency: 'Hätätilanteessa soita aina 112.',
  },

  announcements: {
    title: 'Tiedotteet',
    none: 'Ei tiedotteita.',
  },

  team: {
    title: 'Toisten hoitajien käynnit',
    intro:
      'Tiimisi muiden hoitajien käynnit tänään. Näet ajan ja asiakkaan nimen. Osoite, ohjeet ja kirjaukset näkyvät vain käynnin tekijälle.',
    none: 'Ei näytettäviä käyntejä. Lista näkyy, kun päivän työnjako on julkaistu ja tiimisi muilla hoitajilla on käyntejä.',
    progress: (done: number, total: number) => `${done}/${total} tehty`,
  },
} as const;
