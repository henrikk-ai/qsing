# Qsing

Låtbok för gitarr till iPhone och iPad (Capacitor 9). Egna låtar med ackord och tabbar, inläsning av låtblad från PDF och bild, transponering, capo, greppbilder, spellistor, stämapparat och metronom.

Allt sparas på enheten. Inga låtar ligger i repot.

## Till TestFlight

1. Registrera paket-id `se.kusing.qsing` under *Certificates, IDs & Profiles → Identifiers*. Inga extra rättigheter behövs.
2. **App Store Connect → Appar → +**: skapa appen med det paket-id:t.
3. Lägg in samma *Secrets* som i Nätkoll (Settings → Secrets and variables → Actions):
   `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `ASC_TEAM_ID` (eller `APPLE_TEAM_ID`)
4. **Actions → Qsing testbygge** körs vid varje ändring och kollar att allt kompilerar.
5. Kör **Actions → Qsing till TestFlight**.

## Låtmappar

Under **Inställningar → Låtmappar** väljer man en mapp i Filer, en mapp på Google Drive eller båda. Qsing letar efter nya PDF:er, bilder, text- och JSON-filer när appen öppnas och läser in dem. Stäng av **Läs in nya låtar automatiskt** för att bli tillfrågad först. Appen har bara läsbehörighet på Google Drive och ändrar inget i mapparna.

Google Drive kräver ett eget Client ID:

1. Skapa ett projekt på console.cloud.google.com och slå på Google Drive API.
2. Välj användartypen **Personal** under Google Auth Platform → Audience.
3. Skapa en klient av typen iOS med bundle-id `se.kusing.qsing`.
4. Klistra in mappens länk och klientens ID i Qsing.

Inloggningen sparas i telefonens nyckelring.

## Spotify

Playknappen i en låt spelar den i bakgrunden via Spotify-appen (kräver Premium). Koppla kontot under **Inställningar → Spotify**:
skapa en app på developer.spotify.com/dashboard, välj Web API, lägg in Redirect URI `qsing-spotify://callback` och klistra in Client ID.
Inloggningen använder PKCE, så ingen hemlig nyckel behövs. Den sparas bara på enheten.

## Importera låtar från JSON

Appen läser filer enligt `docs/song-import.schema.json` (version 1.0): **+ → Hämta från fil**, eller dela filen till Qsing.
Flera filer och flera låtar per fil går bra. Ackorden ligger kvar i sina teckenkolumner, även efter transponering.
Samma källfil (`source.sha256`) läses aldrig in två gånger. Finns titel och artist redan måste man själv välja att spara en version till.

## Filer

- `www/` – hela appen. `import.js` läser låtblad, `ocr/` innehåller textläsaren (tesseract.js) och pdf.js
- `www/songjson.js` – JSON-importen
- `native/CapacitorView.swift` – ljud, låtmapp, Google Drive, nyckelring, inloggning och tänd skärm
- `script/setup-native.mjs` – behörighetstexter, filtyper, ikon och startbild
- `resources/` – ikon och startbild
- `.github/workflows/` – testbygge och TestFlight

Kräver Node 24.
