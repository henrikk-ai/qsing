// Körs efter `npx cap add ios`. Lägger in pluginet, behörighetstexter, filtyper, ikon och startbild.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = path.join(root, 'ios/App/App');
const stop = m => { console.error(m); process.exit(1); };
if (!fs.existsSync(app)) stop('Hittar inte ios/App/App – kör först: npx cap add ios');

// 1. Vy och plugin
fs.copyFileSync(path.join(root, 'native/CapacitorView.swift'), path.join(app, 'CapacitorView.swift'));

// 2. Info.plist
const plistPath = path.join(app, 'Info.plist');
let plist = fs.readFileSync(plistPath, 'utf8');
if (!plist.includes('NSMicrophoneUsageDescription')) {
  const extra = `
	<key>NSMicrophoneUsageDescription</key>
	<string>Qsing lyssnar på gitarren när du använder stämapparaten. Ljudet sparas inte.</string>
	<key>NSCameraUsageDescription</key>
	<string>Qsing använder kameran när du fotar ett låtblad för att läsa in ackorden.</string>
	<key>NSPhotoLibraryUsageDescription</key>
	<string>Qsing läser in låtblad från bilder som du väljer.</string>
	<key>ITSAppUsesNonExemptEncryption</key>
	<false/>
	<key>LSSupportsOpeningDocumentsInPlace</key>
	<false/>
	<key>CFBundleDocumentTypes</key>
	<array>
		<dict>
			<key>CFBundleTypeName</key>
			<string>Låtblad</string>
			<key>CFBundleTypeRole</key>
			<string>Viewer</string>
			<key>LSHandlerRank</key>
			<string>Alternate</string>
			<key>LSItemContentTypes</key>
			<array>
				<string>com.adobe.pdf</string>
				<string>public.plain-text</string>
				<string>public.json</string>
			</array>
		</dict>
	</array>
`;
  plist = plist.replace(/<\/dict>\s*<\/plist>\s*$/, extra + '</dict>\n</plist>\n')
    .replace('<string>armv7</string>', '<string>arm64</string>')
    .replace(/(<key>CFBundleDevelopmentRegion<\/key>\s*<string>)en(<\/string>)/, '$1sv$2');
  if (!plist.includes('NSMicrophoneUsageDescription')) stop('Kunde inte uppdatera Info.plist');
  fs.writeFileSync(plistPath, plist);
}

// 3. Ikon och startbild
const cat = path.join(app, 'Assets.xcassets');
fs.copyFileSync(path.join(root, 'resources/icon-1024.png'), path.join(cat, 'AppIcon.appiconset/AppIcon-512@2x.png'));
const splash = path.join(cat, 'Splash.imageset');
for (const f of fs.readdirSync(splash).filter(f => f.endsWith('.png'))) fs.copyFileSync(path.join(root, 'resources/splash-2732.png'), path.join(splash, f));

console.log('✔ Qsing: plugin, Info.plist, ikon och startbild på plats');
