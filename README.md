# ElectroSchool

Simulátor elektrických schémat pro výuku i praxi: **schéma** podle ČSN EN 60617, **realistické zapojení** přístrojů barevnými vodiči, **simulace** (proudy, napětí, motory, ochrany) a **kalkulačky** pro elektrikáře. Čte a ukládá soubory `.cad` programu CADe_SIMU.

- **Webová verze:** https://duppi09.github.io/electroschool/ – stačí otevřít v prohlížeči (Chrome, Edge, Safari, Firefox) – viz složka `docs/` (GitHub Pages). V Chrome a Edge se ukládá přímo do souboru (další ⌘S / Ctrl+S přepíše tentýž soubor), v ostatních prohlížečích se soubor stáhne. Funguje i offline a dá se nainstalovat jako aplikace.
- **Aplikace pro macOS:** `./build.sh` → `build/ElectroSchool.app`.

Obě verze sdílejí tentýž kód ve složce `app/`.

## Sestavení

```bash
./build_web.sh   # webová verze do docs/
./build.sh       # aplikace pro macOS (vyžaduje Xcode / swiftc)
open ios/ElectroSchool.xcodeproj   # aplikace pro iPadOS
```

### Klávesové zkratky
Přehled zkratek otevřete klávesou **?**, **F1**, **⌘/** nebo tlačítkem ⌨. Na Macu je v menu Nápověda.
- **Všude:**
  - ⌘1–⌘4 přepne záložky Schéma, Realita, DPS a Kalkulačky.
  - ⌘R nebo F5 spustí a zastaví simulaci, Esc běžící simulaci zastaví.
  - ⌘E exportuje PNG.
  - F zobrazí vše, + a − přibližují a oddalují.
  - / skočí do hledání v paletě.
  - Q přepíná poslední nástroj a kurzor, I zapíná a vypíná informace o součástce.
- **Schéma:**
  - V je výběr, W, N a E kreslí vodič fázový, nulový a PE.
  - A zapíná automatické vodiče, P přetrasuje vodiče, T vloží text.
  - R otočí výběr, Enter otevře vlastnosti a ⌘D duplikuje výběr.
  - ⇧ + šipky posunou výběr o 5 kroků rastru.
- **Realita:**
  - V je výběr, W kreslí vodič.
  - 0–9 volí barvu vodiče (0 = automaticky podle normy).
  - Enter otevře vlastnosti přístroje.
- **DPS:**
  - V je výběr, T ruční spoj, J propojka.
  - A trasuje, P doplní propojky, L rozmístí součástky.
  - R otočí součástku, B přepne pohled shora a zespodu, X otevře export k leptání.
  - Enter nastaví rozteč, ⇧ + šipky posunou součástku o 5,08 mm.

### Plošný spoj k vyleptání (záložka DPS)
Ze schématu z kategorie Elektrotechnika vznikne **jednovrstvá deska plošných spojů**. Spoje jsou jen na spodní straně, součástky jsou nahoře.
- **Velikost desky:** malá 50 × 50 mm, střední 100 × 80 mm, velká 160 × 100 mm (Eurokarta), nebo **vlastní rozměr** 15–300 mm (volba „Vlastní rozměr…“).
  - U vlastního rozměru zůstanou součástky na místě. Jen ty mimo desku se přesunou dovnitř a spoje se dopočítají. Volitelně se dají rozmístit znovu.
  - U předvolených velikostí se součástky rozmístí znovu.
- **Rozmístění:** „Rozmístit“ zmenší rozložení schématu na desku, takže součástky leží vedle těch, se kterými jsou spojené. Součástky jde táhnout v rastru 1,27 mm a otáčet klávesou R. Spoje k přesunuté součástce se dopočítají samy.
- **Rozteč vývodů:** každá součástka má výchozí pouzdro, např. rezistor 10,16 mm, LED 2,54 mm, TO-92, TO-220, DIP-4, DIP-14 nebo svorkovnice 5,08 mm. Rozteč, rozteč řad a vrták nastavíte dvojklikem na součástku na desce. Rozteč jde zadat i ve vlastnostech součástky ve schématu.
- **Trasování:**
  - Postup: A* v rastru 1,27 mm. Spoje se nesmí křížit a dodržují izolační mezeru 0,4 mm. Když spoj nejde vést, router vytrhne překážející spoje a vede je znovu (rip-up and reroute).
  - Co zbude, ukazují žluté čáry. Doplníte to tlačítkem „Propojky“ (drátové propojky ze strany součástek), nebo ručním spojem (T) či propojkou (J).
  - Kontrola mezer označí problémy červenými kroužky.
- **Tisk přímo z aplikace:** tlačítko „Tisknout…“ v exportu nebo ⌘P vytiskne motiv mědi, osazovací plán, vrtací plán nebo všechno, každé na vlastní stránku, v měřítku 1 : 1 a bez dalšího programu.
  - Na Macu a iPadu se otevře systémový tiskový dialog, ve webu tiskový dialog prohlížeče.
  - ⌘P (tlačítko Tisk) ve Schématu a v Realitě vytiskne zapojení na stránku A4.
- **Export k leptání:** SVG v měřítku 1 : 1, nebo jedna stránka HTML se vším k tisku. Tiskněte na 100 %.
- **Tonerový přenos:** motiv mědi je čistě černý na bílé (žádné šedé okraje, tisk bez úspory barev). Volba **Rezerva na
  podleptání** (+0,1 mm doporučeno, +0,2 mm pro slabší toner) rozšíří spoje a plošky, aby je kyselina na okrajích
  nepodleptala. Tiskněte laserem na lesklý papír, sytost na maximum, bez zrcadlení (motiv je z pohledu součástek).
- **Plošky a mezery:** průměr plošky se řídí roztečí – mezi sousedními ploškami zůstává ≥ 0,9 mm (rozteč 2,54 mm, např.
  TO-92 nebo DIP → plošky 1,64 mm). Přídavek na podleptání se u každého spoje a plošky omezí tak, aby k mědi jiného spoje
  zůstalo ≥ 0,5 mm; export upozorní, je-li někde mezera pod 0,4 mm.
- Oprava 1.34: v motivu mědi (export / tisk) měly plošky omylem obrys 1 mm a sousední se slévaly – opraveno.
- **Kontrola před tiskem:** když spoj vede příliš blízko cizí plošky nebo cizího spoje (kontakty by se po vyleptání
  spojily), export / tisk se zastaví a nabídne **Opravit** – takové spoje smaže a znovu natrasuje s předepsanou mezerou
  (co nejde vést, zůstane pro propojku). Upozorní také na součástky, jejichž vývody jsou spojené už ve schématu
  (např. B + E tranzistoru).
- **Tisk schématu a jednopólového schématu** má maximální kontrast: šedé čáry a texty jsou čistě černé, světlé výplně bílé,
  barevné prvky (N, PE…) zůstávají. Realita se tiskne barevně jako obrázek.
  - Motiv mědi: bílé tečky ve ploškách označují středy děr pro vrtání. Pro nažehlení toneru i pro fotocestu tiskněte bez zrcadlení.
  - Dále osazovací plán, vrtací plán se seznamem vrtáků a kusovník.
- **Vzhled:**
  - Pohled shora ukazuje měděné spoje a plošky a bílé obrysy součástek (osazovací potisk).
  - Označení součástek se samo umístí tak, aby se nepřekrývalo. Názvy vývodů jsou vidět u lišt, svorkovnic, modulů a relé, u ostatních součástek po najetí myší.
  - Volitelný pohled „Shora – vzhled součástek“ kreslí skutečný vzhled součástek. Pohled zespodu (B) ukazuje měď po vyleptání.
- **První otevření DPS:** vybere se nejmenší deska, na kterou se součástky vejdou, součástky se rozmístí a spoje se rovnou natrasují.
- **Uložení:** deska se ukládá do souboru `.cad` za data reality, pod značkou `#ELECTROSCHOOL-DPS#`.
- Logická hradla se osazují jako DIP-14 (74HC00/02/04/08/32/86) s napájením VCC (pin 14) a GND (pin 7). Desky Arduino se připojují kolíkovou lištou, která obsahuje jen zapojené piny.

### Informace o součástkách (levý panel)
Dole v levém panelu se ukazuje, k čemu součástka slouží, proč se používá a příklady použití.
- Informace jsou k dispozici ještě před umístěním: stačí na součástku v paletě najet myší, nebo ji na iPadu vybrat klepnutím.
- Stejný panel ukáže informace i o součástce vybrané na ploše Schématu nebo Reality.
- V DPS, kde paleta není, se informace zobrazí v rohu nad deskou.
- Panel skryjete křížkem a tlačítkem ⓘ ho zapnete nebo vypnete.
- Texty jsou v `app/info.js`. Test `tools/pcb_test.js` hlídá, že je má každá součástka z palety.

### Vodič spojuje vždy jen dva body, přesun zapojených prvků

- **Jen dvě svorky:** vodič propojí vždy jen dva body, kde začíná a kde končí. Klik na svorku vodič ukončí a další spoj (1–2, 3–4 …) se začne novým klikem. Svorky, přes které vodič jen prochází, ani vodiče, se kterými se překrývá, se s ním nespojí, takže hřeben přes všechny svorky jističů nedělá zkrat. Odbočka z vodiče se spojí jen napříč a s tečkou. Starší soubory z CADe_SIMU, které na spojování souběhů stavěly, se při otevření rozdělí, takže zapojení zůstane, jak ho autor nakreslil.
- **iPad (automatické vodiče):** zůstává vlastní logika, vodiče se po každém propojení dvou bodů přepočítají tak, aby se nepřekrývaly.
- **Přesun zapojeného prvku:** po puštění se vodiče od jeho svorek po nejbližší svorku nebo odbočku samy přepočítají a vedou volnou pravoúhlou cestou. Ostatní vodiče zůstanou beze změny. Během tažení oranžové čárkované čáry ukazují, kam se vodiče připojí. Totéž platí pro posun šipkami.

### Ovládání prstem v simulaci a kontrola propojení

- **Klepnutí v simulaci** stiskne prvek, jehož značka je prstu nejblíž. Ovladatelné prvky (tlačítka, spínače, jističe) mají přednost. Klepnutí na pomocný kontakt stykače nestiskne sousední tlačítko a naopak.
- **Automatické vodiče:** svorka v dosahu prstu má vždy přednost před bodem na vodiči, aby se vodič omylem nepřipojil k cizí síti.
- **Kontrola propojení:** po výběru vodiče se modře zvýrazní všechno, co je s ním opravdu spojené (vodiče i svorky). Tak se snadno najde, když tlačítko ovládá něco, co ovládat nemá.

### Dvoutarifní elektroměr (noční proud, HDO)

V domovní instalaci (Rozvodnice) je **Elektroměr 3f dvoutarifní VT/NT s relé HDO**. Jde o moderní chytrý elektroměr, který měří zvlášť VT (vysoký, denní tarif) a NT (nízký tarif, noční proud). Výstupní relé R1–R2 je v NT sepnuté a ovládá cívku instalačního stykače spotřebičů na NT, třeba bojleru. Normy: ČSN EN IEC 62052-11, ČSN EN IEC 62053-21, ČSN EN 50470-3 (MID), tarifní řízení ČSN EN 62054-11 / -21. V simulaci klik na elektroměr = signál HDO (přepnutí tarifu). Ukázka *Domovní instalace 3f* má bojler zapojený přes relé HDO.

### Elektrotechnika a Arduino

Třetí sada palety **Elektrotechnika** obsahuje:
- **Zdroje a měření:** baterie, zdroj, generátor obdélníku, zem, +5 V, voltmetr, ampérmetr.
- **Pasivní součástky:** rezistor, potenciometr, fotorezistor, termistor NTC, kondenzátor, elektrolyt, cívka, pojistka.
- **Polovodiče:** dioda, Zenerova dioda, LED v šesti barvách, tranzistory NPN a PNP, MOSFET N, stabilizátor 7805.
- **Spínače a relé:** tlačítka, spínač, přepínač, jazýčkový kontakt, relé.
- **Výstupy:** žárovka, bzučák, motorek, sedmisegmentový displej, RGB LED.
- **Logická hradla:** NOT, AND, OR, NAND, NOR, XOR.
- **Desky Arduino:** Uno, Nano, Mega 2560.

Simulace počítá stejnosměrný obvod uzlovou metodou, nelineární prvky (diody, LED, tranzistory) řeší Newtonovou metodou a kondenzátory a cívky průběžně v čase. Vodiče se barví podle napětí (0 V modře, nejvyšší napětí červeně, bez napětí šedě). LED bez rezistoru se spálí, přetížený rezistor shoří a přetížený pin Arduina se ohlásí. Klikáním se ovládají tlačítka, spínače, potenciometr (horní nebo dolní polovina), fotorezistor (světlo, šero, tma) a termistor (teplota).

**Zdroje z elektrotechniky napájejí i silnoproudé prvky:** baterie, zdroj stejnosměrného napětí a napájecí bod +U (se zemí jako 0 V) napájejí také stykače, cívky relé, časovače, signálky a ventily ze sady Průmysl. Cívka dostane napětí zdroje, takže ovládání na 24 V z baterie funguje stejně jako ze zdroje L+ / L−.

Dvojklik na desku Arduino otevře editor programu se sedmi ukázkami. Jazyk je zjednodušené Arduino (C/C++): setup/loop, pinMode, digitalWrite/Read, analogRead/Write (PWM), delay, millis, map, Serial.print/println, proměnné, pole, if/for/while a vlastní funkce. Výstup sériové linky se zobrazí pod deskou. Program se ukládá do souboru .cad.

Další prvky:
- **Přetížení součástek:** tranzistory hlídají ztrátový výkon (BC547/BC557 0,5 W, MOSFET 2 W bez chladiče, nastavitelné) – při přetížení se přehřívají a po chvíli zničí; cívka relé hlídá napětí (nad 1,25× jmenovitého se přehřívá, při trvalém přepětí shoří a relé odpadne). Rezistory hlídají zatížitelnost, LED proud.
- **Automatické rozmístění a trasování DPS:** „Rozmístit“ skládá desku úhledně podle schématu – stejné součástky (relé, tranzistory, rezistory, LED…) v řadách se stejnou roztečí a natočením, pořadí podle schématu; napájecí svorky a konektor Arduina u levého okraje, výstupní svorky u pravého. Žíhání pak posouvá a otáčí celé řady a mění pořadí v nich, aby se spoje co nejméně křížily, a každou variantu natrasuje. Trasování používá vyjednávací metodu (PathFinder) – sítě se vedou opakovaně a sporná místa zdražují, dokud se nerozejdou.
- **Animace proudu:** tlačítko ⚡ Proud (klávesa U) – při simulaci elektrotechniky tečou po vodičích tečky ve smyslu proudu (od + k −); rychlost, velikost a barva podle velikosti proudu (žlutá do 50 mA, oranžová do 0,5 A, červená nad). Proud v každém úseku se počítá z řešení obvodu, vodičem bez proudu (např. k zemi) nic neteče.
- **Svorky a konektory:** svorka jednopólová a dvoupólová (X) pro výstupy na další zařízení; ve schématu značka svorky, v simulaci ukáže napětí mezi svorkami, na DPS svorkovnice do plošného spoje s roztečí 5,08 mm (upravitelná dvojklikem).
- **Moduly a čidla:** měnič step-down (LM2596, snižující, potřebuje na vstupu aspoň o 1,5 V víc), měnič step-up (MT3608, zvyšující, do 28 V), účinnost 90 %. Indukční přibližovací čidla PNP NO a NPN NO pro 10–30 V DC (ČSN EN 60947-5-2), vodiče BN, BU a BK, klepnutí = přiblížení kovu. Rádiový přijímač 433 MHz ASK (NiceRF SRX882S): VCC 2,4–5,5 V, GND, CS (1 = příjem, 0 = spánek), DATA, ANT; klepnutí na tlačítko A–D = signál z ovladače EV1527 (Shift = držet), DATA vysílá skutečné rámce (1T + 31T synchronizace, 24 bitů, T = 350 µs), které Arduino dekóduje i bez knihovny; Arduino umí EEPROM (read, write, update, get, put), obsah vydrží restart simulace; na DPS 7pinová lišta 2,54 mm.
- **Optočlen PC817:** LED a fototranzistor, galvanicky oddělené, s nastavitelným proudovým přenosem CTR. **Fototranzistor** řízený osvětlením.
- **Fotorezistory GL5516, GL5528, GL5537, GL5549:** odpor podle osvětlení R = R₁₀ · (E/10 lx)^−γ. Klikáním se mění osvětlení: tma, šero, místnost, den, slunce.

Ukázky: *Elektronika: LED, tranzistor, kondenzátor, dělič*, *Arduino: semafor s tlačítkem pro chodce*, *Elektronika: logická hradla*, *Elektronika: indukční čidlo, optočlen, měnič step-down, fotorezistor*.

### Paleta, lišta nástrojů a zkratky

- **Hledání:** pole *Hledat součástku…* nahoře v paletě hledá ve všech sadách. Enter vloží první nalezenou součástku, Esc hledání vymaže.
- **Lišta nástrojů:** výběr a vodiče (L, N, PE) jsou v horní liště, takže se v paletě nemusí rolovat nahoru.
- **Klávesa Q** (nebo tlačítko ⇄ v liště) přepíná mezi naposledy vybranou součástkou nebo vodičem a kurzorem. Funguje ve schématu i v realitě.

### Vodič spojuje jen své dva konce

Vodič ve schématu propojí vždy jen svorky na svých koncích. Když vede přes další svorky, **nespojí se s nimi**, protože by to byl zkrat, a ten se hledá hůř než chybějící spoj. Svorka, přes kterou vodič jen prochází, má červený kroužek a po najetí myší se ukáže vysvětlení. Starší soubory z CADe_SIMU, kde se takové svorky spojovaly, se při otevření rozdělí, takže zapojení zůstane, jak ho autor nakreslil. Soubory uložené v ElectroSchool nesou značku a nedělí se.

Výběr rámečkem vybere každý prvek, kterého se rámeček dotkne, i jen malou částí.

### Označený vodič a popisky pinů
- Označený vodič má oranžový lem a zůstane ve své barvě, takže je označení vidět i u modrého vodiče. Totéž platí v Realitě.
- Oranžově se zvýrazní i vše, co je s označeným vodičem spojené.
- Desky Arduino mají piny popsané celými názvy (D2, D3~, A0, GND, 5V), svisle podél pinu.
- Barvy popisků: napájení je červené, analogové vstupy žluté, GND šedé.

### Výběr a mazání celého vodiče

Klik (klepnutí) na vodič označí celý vodič, tedy všechny jeho úseky od svorky nebo odbočky po další svorku nebo odbočku. Klávesa ⌫ ho smaže celý. Druhý klik na už označený vodič vybere jen tento úsek (třeba pro posun) a další klik zase celý vodič. Rámeček i výběr se Shiftem berou vodiče také celé.

### Posun úseku vodiče

Ve schématu vyberte úsek vodiče (klik/klepnutí, nebo více úseků se Shiftem či rámečkem) a táhněte ho. Napojené vodiče, odbočky i svorky přístrojů ho následují: kolmé navazující vodiče se prodlouží nebo zkrátí, jinde se doplní pravoúhlé zalomení. Konec napojený na svorku nebo kolmý vodič se posouvá jen kolmo k úseku, úsek se tak natáhne nebo zkrátí bez překryvů. Funguje na Macu, webu i iPadu, Zpět vrátí celý posun.

### Automatické vodiče (výchozí na iPadu)

Tlačítko **Automatické vodiče** ve schématu: zvolíte vodič (L, N nebo PE), klepnete na první svorku (nebo na existující vodič)
a pak na druhou. Po každém propojení se **přepočítají všechny vodiče schématu**: vedou pravoúhle, vodiče různých sítí se
nepřekrývají, nevedou přes cizí svorky ani se nelomí na cizím vodiči (křížení zůstává). Začátek je označen zeleně, cíl pod prstem
modře, přerušovaná čára ukazuje, co se spojí. Bod se vybere až po zvednutí prstu, takže lze prstem doladit, kam míříte.
Tlačítko **Přetrasovat** přepočítá vodiče kdykoli. Přepočet zachová všechna spojení; vodiče, které nevedou k žádné svorce, zaniknou.

### iPad (iPadOS 17+)

Projekt `ios/ElectroSchool.xcodeproj` používá stejné HTML/JS ze složky `app/` (přidané jako složka, změny se projeví při dalším sestavení).
Ovládání dotykem: klepnutí = klik, tažení = přesun / natažení vodiče, dvojí klepnutí = vlastnosti, dlouhý stisk = zrušit nástroj,
dva prsty = posun a přiblížení. Soubory `.cad` se otevírají a ukládají přes aplikaci Soubory, PNG se sdílí přes nabídku Sdílet.

Nahrání do App Store / TestFlight: v Xcode vyberte v *Signing & Capabilities* svůj tým (případně změňte Bundle Identifier),
cíl *Any iOS Device*, pak *Product → Archive → Distribute App*.

Testy (JavaScriptCore z macOS):

```bash
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc
$JSC app/core.js tools/elektro_test.js -- Priklady
$JSC app/core.js app/real.js tools/real_test.js -- Priklady
$JSC app/core.js app/real.js tools/route_test.js -- Priklady
$JSC app/core.js app/real.js tools/demo_domov.js -- test
$JSC app/core.js app/real.js tools/domov3f_test.js
$JSC app/calc.js tools/calc_test.js
$JSC app/core.js app/real.js tools/reroute_test.js -- Priklady
$JSC app/core.js app/elec.js tools/elec_test.js
$JSC app/core.js tools/wires_test.js
```

Ukázková schémata ve složce `Priklady/` (kromě souborů „ElectroSchool – …“) pocházejí z repozitáře [ELECTROALL/CADE-SIMU](https://github.com/ELECTROALL/CADE-SIMU).

## Původní popis

Nativní macOS aplikace pro kreslení a simulaci elektrických (stykačových) schémat.
Je to nově napsaná náhrada windowsového programu CADe_SIMU – čte a ukládá jeho soubory `.cad`.

## Spuštění
Aplikace je nainstalovaná v `/Applications/ElectroSchool.app`. Soubory `.cad` lze otevřít z menu,
přetažením do okna nebo přes „Otevřít v aplikaci“ ve Finderu. Ukázky jsou v menu **Příklady…** a ve složce `Priklady/`.

## Ovládání
- **Kreslení:** součástku vyberte v paletě a klikněte do plátna (R = otočit). Vodič: W, klik–klik, konec na svorce nebo dvojklikem.
- **Úpravy:** dvojklik = vlastnosti (označení, svorky, čas, barva), tažení = přesun, ⌫ = smazat, ⌘Z/⇧⌘Z, ⌘C/⌘V.
- **Simulace (⌘R):** jističe a vypínače se zapínají kliknutím, tlačítka držením myši (Shift+klik = zůstane stisknuté),
  klik na tepelné relé = vybavení. Kontakty se řídí cívkou / tlačítkem se **stejným označením**.
- Vodiče se v simulaci barví podle potenciálu (L1 hnědá, L2 černá, L3 šedá, N modrá, PE zelená). Zkrat vybaví jistič.
- **Tmavý režim:** tlačítko ◐ v horní liště přepíná světlý / tmavý motiv (pravé tlačítko nebo dlouhý stisk = automaticky podle systému);
  na Macu také v menu Zobrazení. Přizpůsobí se lišta, paleta, dialogy, kalkulačky, schéma (tmavý papír, světlé značky, barvy simulace
  zůstávají čitelné) i montážní deska v Realitě. Export PNG a tisk zůstávají vždy na bílém papíře.

## Měření a ochrany
- **Voltmetr, ampérmetr** (paleta *Měření*): v simulaci ukazují hodnotu na displeji. Ampérmetr zapojený přímo na síť je zkrat.
- **Transformátor 230/24 V** (*Napájení*): sekundár je samostatný zdroj (fialové vodiče); napětí lze ve vlastnostech změnit.
  Primár odebírá výkon podle zátěže sekundáru. Uzemnění 0 V sekundáru na PE není zkrat.
- **Motorový spouštěč** (*Jištění*): ruční zapnutí, zkratová spoušť a tepelná spoušť třídy 10 (nastavení Iᵣ ve vlastnostech,
  6 × Iᵣ vybaví asi za 15 s). Stejnou tepelnou spoušť má i tepelné relé, pokud mu nastavíte Iᵣ.
- **Proudový chránič 30 mA** 2P a 4P (*Jištění*): vybaví, když se proud vrací jinudy než přes chránič (např. přes PE).
  Klik na zapnutý chránič = tlačítko TEST.
- Zátěže mají jmenovité příkony (cívka 8 W, časové relé 3 W, signálka 2 W, houkačka 15 W, ventil 6 W) a jmenovité napětí
  podle zdroje (230 V, 24 V DC nebo sekundár transformátoru). Motor odebírá proud podle výkonu (ve vlastnostech, výchozí 4 kW)
  a při rozběhu 6 × Iₙ. Ukázka: *Příklady… → Měření a ochrany*.
- Prvky s kódy 20000+ jsou rozšíření ElectroSchool – původní CADe_SIMU je v souboru nepozná.

## Rozvaděč – jednopólové schéma
Záložka **Rozvaděč** (⌘4) popisuje rozvaděč jedním datovým modelem: přívod (soustava, síť, hlavní jistič, elektroměr,
přívodní kabel, přepěťová ochrana, hlavní vypínač, soudobost) → skupiny s proudovými chrániči → obvody (druh, příkon, fáze,
jistič, kabel, průřez, délka, uložení). Jednopólové schéma se z něj kreslí samo (značky ČSN EN 60617) včetně tabulky obvodů.
- **Šablona…** – byt 3+kk, rodinný dům, dílna, chata; **+ Obvod**, **+ Chránič**, **Přívod…**; dvojklik / Enter = úprava, ← → = přesun obvodu.
- **Navrhnout jištění** – jistič podle druhu obvodu a proudu Ib, nejmenší průřez s Iz ≥ In a vyhovujícím úbytkem napětí.
- **Vyvážit fáze** – rozdělí jednofázové obvody na L1–L3 (světla vždy na různé fáze).
- **Kontrola** (i průběžně v levém panelu): Ib ≤ In ≤ Iz (ČSN 33 2000-4-43), úbytek napětí 3 % / 5 % včetně přívodu
  (ČSN 33 2000-5-52 příl. G), zásuvky a koupelna za chráničem 30 mA (ČSN 33 2000-4-41, 33 2000-7-701), světla v bytech za
  chráničem, zásuvky 16 A jištěné max. 16 A (ČSN 33 2130), chránič jištěný proti přetížení, počet obvodů na chránič, typ
  chrániče, selektivita, nerovnoměrnost fází, soudobý proud proti hlavnímu jističi, přepěťová ochrana, síť TT.
- Iz jsou orientační hodnoty (Cu, PVC 70 °C, 30 °C, bez přepočtu na seskupení). Výuková pomůcka, nenahrazuje projekt ani revizi.
- Rozvaděč se ukládá do souboru `.cad` (za data reality a DPS), PNG a tisk exportují schéma na bílém papíře.
- **Rozvaděč postavený v Realitě (nebo nakreslený ve Schématu):** tlačítko **⇢ Rozvaděč** (Realita, Schéma) nebo **⇠ Z reality**
  (Rozvaděč) projde zapojení: přívod → hlavní jistič / vypínač → chrániče → jističe → spotřebiče za nimi (zásuvky, svítidla,
  sporák, bojler, motory, i přes spínače a spojovací svorky). Zjistí fázi každého obvodu, druh a příkon spotřebičů a vytvoří
  jednopólové schéma. Opakované převzetí zachová délky, průřezy a uložení kabelů.
- **Jmenovité hodnoty a popisy u přístrojů:** jistič (charakteristika + In, popis obvodu), chránič (In, IΔn, typ), vypínač a
  pojistka (In) – upravují se ve vlastnostech přístroje ve Schématu i v Realitě, zobrazují se na přístroji i u značky a úpravy
  v záložce Rozvaděč se zapisují zpět. Uloženo v poli t[1], které CADe_SIMU nepoužívá.
- **Štítky** – tisk popisových štítků 1 : 1 (modul 17,5 mm, řada 12 modulů).
- **⇢ Na lišty DIN** (opačný směr) – hlavní vypínač, chrániče a jističe z rozvaděče se rozmístí na lišty DIN v Realitě
  (řada 12 modulů, skupina chrániče pohromadě) s označením, jmenovitými hodnotami a popisy obvodů – bez vodičů a spotřebičů.
  Zapojení se dělá ručně; **⇢ Rozvaděč** pak z hotového zapojení znovu vytvoří jednopólové schéma.
- **Lišty DIN v Realitě:** po převodu z rozvaděče se kreslí skutečné lišty (TS 35). Modulární přístroj se při přesunu
  i vložení magneticky přichytí na nejbližší lištu (střed na lištu, mřížka 9 mm) a přimkne k sousedovi (mezera do 18 mm
  se zavře), na obsazeném místě skočí na nejbližší volné. Když se na lištu nevejde, **lišta se prodlouží**. Přístroj puštěný
  mimo lištu dostane vlastní lištu. Smazaný přístroj – sousedé se přisunou. **+ Lišta DIN**, klik = výběr, tažení = přesun
  i s přístroji, dvojklik = délka, ⌫ = smazat. Lišty se ukládají do `.cad`.
- **Propojení Rozvaděč ⇄ Realita ⇄ Schéma (průběžně):** nový obvod / chránič v Rozvaděči se hned objeví na liště za
  předchozím přístrojem (ostatní se odsunou) i ve Schématu, smazaný zmizí, přesun ← → přesune i přístroj na liště. Při
  návratu do záložky Rozvaděč se převezmou změny z Reality: přidané, odebrané a přesunuté přístroje (jistič patří
  k chrániči nalevo na téže liště, obvody bez chrániče mají vlastní lištu). Označení (-FA…, -FI…) jsou vždy jedinečná.
- Barvy: jističe se podle norem barevně neoznačují (ČSN EN 60898-1 předepisuje natištěnou charakteristiku a In, např. B16);
  barevný terčík podle jmenovitého proudu mají pojistkové vložky D / D0 (ČSN EN 60269-3) – v Realitě se tak i kreslí.

## Kalkulačky
Záložka **Kalkulačky** (⌘2, zpět na schéma ⌘1): Ohmův zákon a výkon, proud motoru a jištění, úbytek napětí
a průřez vodiče, hvězda/trojúhelník, otáčky a skluz, kompenzace účiníku, odpory sériově/paralelně, spotřeba a cena energie.
Počítá se průběžně při psaní; čísla lze psát s desetinnou čárkou i s předponou (4k7, 2,2k).
Testy: `jsc app/calc.js tools/calc_test.js`.

## Jak simulace počítá
- Síť TN 3×400/230 V, 50 Hz (fázory L1, L2, L3 po 120°), N a PE na potenciálu země, stejnosměrný zdroj 24 V.
- Napětí se počítají uzlovou metodou: cívky, žárovky a vinutí motorů jsou odpory, zdroje ideální.
  Proto fungují i sériová zapojení (dvě žárovky v sérii svítí slabě, cívka v sérii se žárovkou nepřitáhne),
  sdružené napětí 400 V mezi fázemi a vodič „pod napětím přes zátěž“ při přerušeném nuláku.
- Cívka přitáhne / signálka svítí od 70 % jmenovitého napětí (230 V AC, resp. 24 V DC); jas žárovky ~ U².
- Motor: z napětí vinutí se spočítá sousledná a zpětná složka; moment ~ |U1|² − |U2|². Z toho plyne směr otáčení,
  třetinový moment ve hvězdě (1350 ot/min) proti trojúhelníku (1450 ot/min) i ztráta točivého pole při výpadku fáze.
  U motoru se zobrazuje otáčkoměr (ot/min), počítadlo otáček Σ a napětí na vinutí.
- Zkrat (přímé spojení různých potenciálů včetně fáze–PE) vybaví jistič, bez jističe přepálí pojistku.
- Vodiče se spojují ve společných koncových bodech, ve svorkách a ve spojovacích tečkách; křížení bez tečky spojené není.
- Zjednodušení: motor při výpadku fáze vždy doběhne (skutečný nezatížený motor by mohl běžet dál na dvě fáze),
  jistič nevybavuje přetížením (jen zkratem), úbytky na vedení se nepočítají, impedance zátěží jsou činné odpory.

Testy: `jsc app/core.js tools/elektro_test.js` (jsc = /System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc).

## Co umí
Napájení (1f, 3f, DC), vodiče, pojistky, jističe, tepelné relé, stykače, vypínače, pomocné a časové kontakty,
tlačítka, přepínače, koncové spínače, cívky, časová relé (zpožděný přítah/odpad), signálky, houkačku, ventil,
motory (3f, Y/Δ, 1f), GRAFCET (kroky, přechody, akce S/R) a jednoduchý pneumatický válec, čáry/tvary/text.

Prvky původního programu, které zatím podporované nejsou (PLC, logická hradla, měniče, další pneumatika…),
se zobrazí čárkovaným rámečkem a při uložení zůstanou v souboru zachované.

## Sestavení ze zdrojů
```bash
./build.sh
```
Vyžaduje Xcode (swiftc). Výsledek: `build/ElectroSchool.app`. Testy jádra: `tools/test.js` (spouští se přes `jsc`).

## Struktura
- `app/` – jádro (core.js: formát .cad + simulace, symbols.js: značky, ui.js: editor)
- `mac/` – nativní obal (Swift, WKWebView) a ikona
- `Priklady/` – ukázková schémata z původního repozitáře


## Záložka Realita

Stejné schéma zobrazené jako skutečné přístroje (jističe na DIN liště, stykače, tlačítka, signálky, motor se svorkovnicí…), které se propojují barevnými vodiči.

- **Přístroje** jsou tytéž prvky jako ve schématu. Prvky se stejným označením se skládají do jednoho přístroje: cívka + hlavní + pomocné kontakty = jeden stykač, tlačítko s více kontakty = jedno tlačítko s více kontaktními bloky. Přístroj vložený v realitě se objeví i ve schématu (na volném místě) a naopak.
- **Vodič** natáhnete tažením ze svorky na svorku, nebo klikáním (svorka → lomové body → svorka). Barvu zvolíte v paletě; dvojklikem na vodič ji změníte nebo vodič smažete.
- **Barvy přístrojů** jsou ve výchozím stavu černobílé; dvojklikem na přístroj nastavíte barvu těla a hmatníku/páčky (u signálky barvu světla).
- **⇣ Zapojit podle schématu** natáhne vodiče podle schématu (L1 hnědá, L2 černá, L3 šedá, N modrá, PE zelenožlutá).
- **⇡ Překreslit schéma** smaže vodiče schématu a nakreslí je znovu podle reality (automatické vedení kolmých vodičů, značky zůstanou na místě).
- **Barvy vodičů podle normy:** aplikace určí funkci každého vodiče ze zapojení (L1/L2/L3, N, PE, řídicí obvod AC/DC – i spínaný vodič za spínačem má barvu své fáze) a obarví ho podle zvolené normy:
  - *ČSN EN IEC 60445 / ČSN 33 2000-5-51 (instalace):* L1 hnědá, L2 černá, L3 šedá, N světle modrá, PE zelenožlutá.
  - *ČSN EN 60204-1 (stroje, rozvaděče):* silové obvody černá, řídicí AC červená, řídicí DC tmavě modrá, N světle modrá, PE zelenožlutá.
  Barva „A“ v paletě obarví nový vodič automaticky, **Přebarvit podle normy** opraví všechny, **Kontrola barev** označí vodiče se špatnou barvou (výuka). Najetím na vodič se zobrazí jeho funkce a správná barva.
- **Porovnat** vypíše rozdíly mezi realitou a schématem a označí dotčené svorky červeně.
- **Simulace v realitě** počítá jen s nataženými vodiči – zapomenutý vodič se projeví stejně jako ve skutečnosti. Najetím na svorku změříte napětí.
- Realistické zapojení se ukládá do souboru .cad za jeho konec (původní CADe_SIMU ho ignoruje). GRAFCET v realitě zobrazen není a zůstává propojený podle schématu.


### Barvy vodičů v Realitě
Volba barev (seznam v liště Reality, nabídne se i u „Zapojit podle schématu“): **ČSN EN IEC 60445** (instalace – L1 hnědá,
L2 černá, L3 šedá, N modrá, PE zelenožlutá), **ČSN EN 60204-1** (stroje – silové černé, ovládací AC červené, DC modré)
a **Přehledně – každý spoj jinou barvou** (výuka): sousední spoje na svorkách téhož přístroje mají vždy různou barvu,
barvy se rozprostřou rovnoměrně, PE zůstává zelenožlutý a N modrý. V tmavém motivu mají vodiče světlý obrys.

## Domovní instalace

V paletě (Schéma i Realita) se nahoře přepíná sada **Průmysl / Domovní instalace**. Domovní sada je rozdělená podle norem:

| Skupina | Norma | Prvky |
|---|---|---|
| Rozvodnice | ČSN 33 2000-4-41, ČSN 33 2000-5-53 | přípojka 230 V / 3×400 V, elektroměr 1f (1-3 / 4-6) a 3f, hlavní vypínač 3P, jističe 1P/3P, proudové chrániče 2P/4P 30 mA, pojistka |
| Spínače | řazení dle ČSN EN 60669-1 | č. 1 jednopólový, č. 2 dvoupólový, č. 5 sériový (dvě kolébky), č. 6 střídavý (schodišťový), č. 7 křížový, tlačítko č. 1/0 |
| Zásuvky | ČSN EN 60884-1, ČSN 35 4516, ČSN EN 60309 | zásuvka 230 V s ochranným kolíkem, zásuvka 400 V 16 A a 32 A (CEE 5p, „motorová“) – v simulaci kliknutím zapojíte spotřebič; měření ukáže sled fází (pravotočivý / levotočivý), chybějící fázi, N a PE |
| Svítidla a spotřebiče | ČSN EN 60598, ČSN EN 62080 | svítidlo, zvonek, sporák / varná deska 3f, ohřívač vody (bojler), ventilátor – příkon ve W |
| Ovládací přístroje | ČSN EN 60669-2-1, -2-2, -2-3 | impulsní relé, schodišťový automat, pohybové čidlo, časová relé (zpožděný přítah / odpad), instalační stykač 2P, termostat, soumrakový spínač, spínací hodiny (zkrácený čas zap/vyp) |
| Spojování | ČSN EN 60998 | spojovací svorky 3× a 5× |

Barvy vodičů odpovídají ČSN EN 60445 (L hnědá/černá/šedá, N světle modrá, PE zelenožlutá). Měření myší na zásuvce ukáže napětí L–N, zda je připojen ochranný kolík a zda není fáze na nulové dutince. Ukázky: *Příklady → Domovní instalace (schodiště, zásuvka, impulsní relé)* a *Domovní instalace 3f (sporák, motorová zásuvka, bojler)*. Testy: `jsc app/core.js app/real.js tools/demo_domov.js -- test`.


## Kalkulačky (přehled)

Záložka Kalkulačky je rozdělená do sekcí, nahoře je vyhledávání (např. „jistič“, „chránič“, „LED“):

- **Základy:** Ohmův zákon, výkon a proud 1f/3f (P, S, Q), odpory sériově/paralelně, reaktance a impedance RLC.
- **Vedení a jištění:** průřez vodiče a jistič podle uložení (A1–E), teploty a souběhu (ČSN 33 2000-5-52, Ib ≤ In ≤ Iz), úbytek napětí, impedance smyčky a zkratový proud – vypne jistič B/C/D do 0,4 s a jaká je největší délka vedení (ČSN 33 2000-4-41).
- **Ochrana a revize:** proudový chránič (vybavovací časy, odpor uzemnění TT), izolační odpor (ČSN 33 2000-6), význam kódu krytí IP.
- **Motory a pohony:** proud motoru a jištění, otáčky a skluz, hvězda/trojúhelník, kompenzace účiníku, třífázový motor na 230 V (Steinmetz).
- **Domácnost a spotřeba:** soudobý příkon a hlavní jistič, spotřeba a cena energie, ohřev vody v bojleru, osvětlení místnosti.
- **Převody a elektronika:** transformátor, AWG ↔ mm², předřadný odpor pro LED.

Tabulkové hodnoty jsou orientační (Cu, PVC); pro projekt a revizi platí aktuální znění norem.
