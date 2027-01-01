<div align="center">

# 4 Ristoranti

**Atlante gastronomico delle sfide di Alessandro Borghese (2015–2026).**

Atlante web interattivo delle puntate e dei ristoranti di **4 Ristoranti**, costruito con il design system editoriale **[Carta](https://github.com/AndreaCicca/carta)** (**Bricolage Grotesque**, **Newsreader**, **JetBrains Mono**), palette pastello, tema chiaro/scuro e sfumature atmosferiche dinamiche.

[![Design System: Carta](https://img.shields.io/badge/Design_System-Carta-F2A990?labelColor=171614)](https://github.com/AndreaCicca/carta)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Leaflet](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)

[Funzionalità](#funzionalità) · [Stack tecnico](#stack-tecnico) · [Avvio in locale](#avvio-in-locale) · [Geocoding](#framework-di-geocoding-scriptsgeocoding) · [Struttura](#struttura-del-repository)

</div>

---

## Funzionalità

- **Atlante & Mappa**: mappa interattiva Leaflet (Esri Canvas Light / Dark Gray) con tre livelli di dettaglio (**Vincitori**, **Tutti i ristoranti**, **Per località**), indirizzi stradali reali dei locali, filtri Italia / Estero / Tutte, filtro rapido per stagione (`S01`–`S12`), cronaca editoriale automatica e classifica delle città più visitate.
- **Archivio Episodi**: ricerca istantanea su location, vincitore, concorrenti, indirizzi, titolare, tema e categoria speciale; filtri per ambito (`Italia`, `Estero`, `Senza coord.`), ordinamento, raggruppamento per stagione ed esportazione CSV.
- **Vicino a Me**: calcolo distanze (Haversine) sulle coordinate precise dei ristoranti con geolocalizzazione GPS oppure 8 città italiane di riferimento e mini-mappa con pin numerati `#1–#8`.
- **Concierge Locale**: motore di suggerimento deterministico 100% client-side con cluster semantici gastronomici e prompt rapidi.
- **Scheda dettaglio (drawer)**: vincitore in evidenza con indirizzo verificato e badge di precisione, concorrenti espandibili con indirizzo stradale, `"Centra sulla mappa →"` e link diretti a Google Maps / Apple Maps / ricerca web, deep-link `#ep=<id>` e scorciatoie da tastiera (`/` cerca, `Esc` chiudi).

## Stack tecnico

- **[Carta](https://github.com/AndreaCicca/carta)** (`packages/carta`, Git submodule) — design system editoriale pastello, controller tema/drawer/toast e adapter CSS per Leaflet
- **TypeScript** (`strict`)
- **Vite 6**
- **Leaflet** (Esri Canvas basemaps, nessuna API key richiesta)

## Avvio in locale

```bash
git clone --recurse-submodules https://github.com/AndreaCicca/4-ristoranti.git
cd 4-ristoranti
npm install
npm run dev        # sviluppo locale su http://localhost:5174
npm run typecheck  # controllo dei tipi TypeScript (tsc --noEmit)
npm run build      # typecheck + build statica in dist/
npm run preview    # anteprima della build di produzione
```

Se hai già clonato il repository senza `--recurse-submodules`:

```bash
git submodule update --init --recursive
# Per aggiornamenti successivi:
git pull --recurse-submodules
```

## Framework di Geocoding (`scripts/geocoding/`)

Il repository include una pipeline modulare e riusabile in TypeScript per trovare e validare gli indirizzi stradali precisi dei singoli ristoranti (vincitori e concorrenti):

- **Provider pluggable**: `ArcGIS` (primario, ottimizzato per POI e indirizzi stradali), `Photon` (fallback OpenStreetMap) e `Nominatim` (fallback terziario per vincitori o modalità `--deep`).
- **Query builder**: rimozione prefissi generici (`Ristorante`, `Trattoria`, `Osteria`, ecc.), estrazione del comune tra parentesi e ancore regionali corrette.
- **Validazione anti-falsi-positivi**: filtro obbligatorio su categorie POI food/hospitality, similarità fuzzy sui token distintivi, recinto geografico (`spatial fence`) per paese e raggio regionale, consenso multi-provider.
- **Override manuali**: `data/places.overrides.json` permette di fissare manualmente indirizzo e coordinate per singoli ristoranti (`"Anno-Stagione-Puntata::slug-nome"`).

```bash
npm run geocode          # esegue la pipeline incrementale e aggiorna data/places.json
npm run geocode:retry    # ritenta solo i ristoranti senza indirizzo esatto
npm run geocode:report   # stampa il report di copertura per stagione e provider
```

Opzioni avanzate CLI: `node scripts/geocode-restaurants.ts --season=12`, `--only-winners`, `--deep`, `--force`, `--limit=20`.

## Struttura del repository

- `index.html`: entry HTML, font e shell editoriale
- `packages/carta/`: Git submodule del design system **[Carta](https://github.com/AndreaCicca/carta)**
- `src/`: codice TypeScript e componenti (`mapView.ts`, `drawer.ts`, `episodes.ts`, `places.ts`, `geo.ts`, `concierge.ts`); `src/styles/main.css` definisce solo gli stili specifici del progetto sopra Carta
- `scripts/`: CLI e framework di geocoding (`geocode-restaurants.ts`, `geocoding/`)
- `data/4ristoranti.json`: dataset episodi (attualmente 132 puntate, 12 stagioni, 528 ristoranti)
- `data/places.json`: indirizzi e coordinate precise risolti dal framework di geocoding
- `data/places.overrides.json`: correzioni manuali opzionali ad alta priorità
- `geocoding.py`: script Python storico per le coordinate di tappa
- `Programma_Televisivo_con_Stagioni_clean.csv`: sorgente tabellare storica

## Aggiornamento dati

1. Aggiungi o modifica gli episodi in `data/4ristoranti.json`.
2. Esegui `npm run geocode` per risolvere automaticamente gli indirizzi stradali dei nuovi ristoranti in `data/places.json`.
3. Esegui `npm run build` per verificare i tipi e rigenerare il bundle statico.
