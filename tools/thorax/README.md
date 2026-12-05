# Thorax-leidraad — Jarev browser tool

**URL:** https://jarev.nl/tools/thorax/ (`noindex`, niet in de sitemap, nergens gelinkt)

Persoonlijke leidraad voor thoraxanesthesie (screening, medicatie, klaarzetlijst, OK-dag per moment) met casussen en een logboek. Deze openbare pagina bevat **geen inhoud**: met een fine-grained token (alleen in `localStorage`, alleen naar `api.github.com`) haalt hij `thorax/leidraad.html` uit een **privé**-repo (standaard `dokjarev/dokjarev.tools`) en toont die. Lokale protocolteksten staan dus niet openbaar.

## Bestanden in de privé-repo
- `thorax/leidraad.html` — de volledige leidraad (één HTML-bestand).
- `thorax/logboek.jsonl` — één afgeronde casus per regel: `rid`, `datum` (JJJJ-MM), `leeftijd` (decennium), `geslacht`, `ingreep`, `redo`, `hoofdstam`, `rol`, `notitie`.

## Gegevens
- Lopende casus (gewicht, lengte, heparine, vinkjes) staat alleen in de browser op het toestel.
- Bij afronden worden die gewist; alleen de logboekregel blijft over en wordt naar de privé-repo geschreven (bij geen verbinding: in de wachtrij tot het weer lukt).
- Geen naam, patiëntnummer, operatienummer of geboortedatum.

## Beveiliging
De CSP staat alleen `api.github.com` als verbinding toe (plus Google Fonts voor de opmaak). Omdat de leidraad één HTML-bestand met inline script is, staat `'unsafe-inline'` aan; de enige bron van die inhoud is de eigen privé-repo.

## Instellen (eenmalig)
1. Fine-grained token: alleen de privé-repo, *Contents: Read and write*, looptijd ≤ 1 jaar (het token van de question reviewer kan hergebruikt worden als de leidraad in `dokjarev.tools` staat).
2. `thorax/leidraad.html` in de privé-repo zetten.
3. Token plakken op jarev.nl/tools/thorax/.
