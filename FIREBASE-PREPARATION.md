# Firebase Spark – voorbereiding (nog uitgeschakeld)

Deze branch is een testvoorbereiding, niet een productieactivatie. De app gebruikt nog steeds `amh-v03` als lokale bron en de bestaande JSON-back-up/import/restore. Geen Firebase-project, billing, cloudopslag, authenticatieverzoek of operationele gegevens bij Google ingericht. De Assessor App en bestaande app.js zijn niet aangepast.

## Scope en ontwerp

- Optionele Google-login in **Beheer → Account & synchronisatie**. Login alleen na een expliciete gebruikersactie (of hervatting van eerder ingeschakelde sync); afzonderlijke bevestiging voordat logboekgegevens worden verstuurd.
- Per lokaal browserprofiel één account/projectbinding. Uitloggen behoudt lokale gegevens en stopt sync. Een ander account wordt geblokkeerd; gebruik geen gedeelde browserprofielen. Om van eigenaar te wisselen: exporteer een eigen backup en gebruik een schoon, afzonderlijk browserprofiel. Geen automatische lokale verwijdering.
- Records uit `parkings` (inclusief VDGS, Follow-Me en overige werkzaamheden), `archive` en `shifts` worden individueel opgeslagen onder `users/{uid}/records/{kind~encodedId}`. Alleen expliciet toegestane velden gaan naar Firestore. GPS-coördinaten/-diagnostiek, cache, kaart, foto's, banner, kleurthema, collectievoorkeuren, persoonlijke profielinstellingen en centrale VDGS-configuratie blijven lokaal. De vrije tekst van de registratie gaat wel mee; vul geen vertrouwelijke persoonsgegevens of coördinaten in.
- De lokale app blijft offline volledig bruikbaar. IndexedDB bewaart de laatst bevestigde cloudrevisies; een offline wijziging is het verschil tussen die revisies en de opgeslagen lokale records. Wanneer de internetverbinding terugkeert, vergelijkt de listener de cloud en het lokale logboek. Geen extra opslag van wachtwoorden, geen Firebase Storage (foto's), geen betaalfuncties. Firestore SDK gebruikt een geheugencache; lokale offline functionaliteit is niet afhankelijk van het SDK.
- Migratie: bestaande record-ID's blijven behouden. Niet-overlappende ID's worden samengevoegd; identieke ID en inhoud wordt geen tweede record. Verschillende records met hetzelfde ID moeten handmatig worden opgelost. Twee historisch bewust apart ingevoerde records met verschillende ID's worden nooit stilzwijgend gededupliceerd.
- Gelijktijdige wijzigingen/een verwijdering op één apparaat tegenover een wijziging op een ander zijn conflicten. Kies expliciet lokaal of cloud; maak eerst een backup. Transactionele revisiecontrole voorkomt stilzwijgend overschrijven. Tombstones behouden de laatste cloudversie; herstellen kan in Beheer. Nog nooit gesynchroniseerde verwijderde records zijn niet herstelbaar via de cloud. Tombstones worden bewust niet automatisch opgeschoond; beheer retentie voor productie.
- Bij volledig JSON-back-upherstel wordt de sync gepauzeerd; na expliciet opnieuw inschakelen volgt een conservatieve samenvoeging, geen massaverwijdering. De app laat geen cloudrecord verdwijnen op basis van een ontbrekend serverdocument.
- Browservergrendeling voorkomt twee gelijktijdige sync-cycli in hetzelfde profiel; externe lokale wijzigingen stoppen de sync totdat de app herladen wordt. Gebruik bij voorkeur één actief appvenster. Pulls tijdens een geopende recordbewerking/archief worden uitgesteld.
- Datatoegang: alleen Google-authenticated en geverifieerde eigenaar met handmatig goedgekeurde UID. Admin maakt `members/{uid}` aan. Clients mogen de ledenlijst niet lezen of wijzigen, mogen geen andere accounts benaderen en kunnen cloudrecords niet hard verwijderen. De projectbeheerders/Google hebben uiteraard de gebruikelijke beheerrechten; dit is geen end-to-end-versleuteling.

## Activeren – uitsluitend na goedkeuring van de eigenaar en passende toestemming voor werkgegevens

1. Maak na toestemming in Firebase Console één project op **Spark**, zonder betaalmethode, zonder Analytics, zonder Storage of Functions.
2. Maak de standaard Firestore-database in Native/Standard-modus, beveiligde modus. Kies bij creatie **europe-west4 (Nederland)** indien beschikbaar; controleer de regio vooraf (is niet vrij te wijzigen). Deze regio betreft Firestore, niet automatisch alle Firebase Authentication-verwerking.
3. Deploy `firestore.rules` naar het goedgekeurde testproject voordat de webconfig wordt ingeschakeld. Schakel Google Authentication in en voeg de daadwerkelijke GitHub Pages-host toe bij Authorized domains; configureer het ondersteuningsadres. Beperk projectbeheerders. Gebruik het gratis abonnement, geen Blaze en geen billing.
4. Registreer een webapp. Neem uitsluitend de openbare webconfig (apiKey, authDomain, projectId, appId, enz.) over in `firebase-config.js`, controleer locatie en zet pas daarna enabled op true in een testbranch. Nooit een service-account, private key of gebruikerswachtwoorden in deze openbare repo. Firebase-webconfig is geen autorisatiesleutel; regels zijn verplicht.
5. Test met fictieve records en twee afzonderlijke Google-testaccounts. Na login verschijnt UID in Beheer. Maak via de beheerconsole voor elk van de goedgekeurde UIDs een document `members/{uid}` aan (lege map volstaat). Controleer tweerichtingensync, Android/iOS web/PWA popup-login, herstel en offline herstart, gebruik van bestaande JSON-backup en accountisolatie. Test ook afmelden, ingetrokken lidmaatschap en quota. Gebruik nog geen werkelijke operationele gegevens.
6. Laat de eigenaar het testresultaat, dataminimalisatie en organisatiebeleid goedkeuren voordat de branch wordt samengevoegd en collega's echte gegevens gebruiken. Houd bestaande handmatige JSON-backups aan; live sync is geen onafhankelijke historische backup.

## Gratis limieten en verbruik

Spark biedt één gratis Firestore-database per project (1 GiB opslag, 50.000 reads/dag, 20.000 writes/dag, 20.000 deletes/dag, 10 GiB uitgaand verkeer/maand; controleer de console/documentatie vóór activering). Per record wordt bij wijziging een transactie uitgevoerd (read + write); lidmaatschapsregels kunnen extra reads veroorzaken. De realtime listener leest bij een nieuwe verbinding mogelijk de gehele persoonlijke historie. Start daarom gefaseerd, zeker wanneer 20 collega's veel historische records hebben. De app gebruikt geen betaalde serverbackups, TTL, functies of Storage; bij quotumoverschrijding blijft het logboek lokaal bruikbaar en kan na reset verder worden gesynchroniseerd. De documentatie:
- https://firebase.google.com/docs/firestore/quotas
- https://firebase.google.com/docs/firestore/pricing
- https://firebase.google.com/docs/firestore/locations
- https://firebase.google.com/docs/firestore/manage-data/enable-offline
- https://firebase.google.com/docs/auth/web/google-signin

## Tests

`node --test tests/cloud-sync.test.cjs` draait lokaal zonder dependencies of netwerk en gebruikt uitsluitend fictieve records.

Voor echte security-rules-validatie is vóór activering de lokale emulator-test verplicht. Installeer in een aparte testomgeving de Firebase CLI (firebase-tools) en de dev-dependencies firebase en @firebase/rules-unit-testing. Gebruik een demo-project, nooit een echt project:

```sh
firebase emulators:exec --project demo-marshalling-logbook --only firestore "node --test tests/firebase-rules.test.cjs"
```

Voer daarna de browseracceptatiepunten uit stap 5 uit. Deze voorbereiding configureert geen echte Firebase-omgeving; de emulator en mobiele live tests zijn nog niet uitgevoerd.
