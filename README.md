# Qsing

Låtbok för gitarr till iPhone och iPad (Capacitor 9). Egna låtar med ackord och tabbar, inläsning av låtblad från PDF och bild, transponering, capo, greppbilder, spellistor, stämapparat och metronom.

Allt sparas på enheten. Inga egna låtar ligger i repot, bara några gamla visor (fria att använda) och övningar som exempel.

## Till TestFlight

1. Registrera paket-id `se.kusing.qsing` under *Certificates, IDs & Profiles → Identifiers*. Inga extra rättigheter behövs.
2. **App Store Connect → Appar → +**: skapa appen med det paket-id:t.
3. Lägg in samma *Secrets* som i Nätkoll (Settings → Secrets and variables → Actions):
   `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`
4. **Actions → Qsing testbygge** körs vid varje ändring och kollar att allt kompilerar.
5. Kör **Actions → Qsing till TestFlight**.

## Filer

- `www/` – hela appen. `import.js` läser låtblad, `ocr/` innehåller textläsaren (tesseract.js) och pdf.js
- `native/CapacitorView.swift` – håller skärmen tänd när en låt är öppen
- `script/setup-native.mjs` – behörighetstexter, filtyper, ikon och startbild
- `resources/` – ikon och startbild
- `.github/workflows/` – testbygge och TestFlight

Kräver Node 24.
