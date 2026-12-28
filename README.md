# 4 Ristoranti

Atlante web interattivo delle puntate e dei ristoranti di **4 Ristoranti** (2015–2026), con estetica editoriale ispirata a `boxoffice` (**Bricolage Grotesque**, **Newsreader**, **JetBrains Mono**), tema chiaro/scuro e sfumature atmosferiche dinamiche.

## Funzionalità

- **Atlante & Mappa**: mappa interattiva Leaflet (Esri Canvas Light / Dark Gray) con marker raggruppati per coordinate condivise, filtri Italia / Estero / Tutte, filtro rapido per stagione (`S01`–`S12`), cronaca editoriale automatica e classifica delle città più visitate.
- **Archivio Episodi**: ricerca istantanea su location, vincitore, concorrenti, titolare, tema e categoria speciale; filtri per ambito (`Italia`, `Estero`, `Senza coord.`), ordinamento, raggruppamento per stagione ed esportazione CSV.
- **Vicino a Me**: calcolo distanze (Haversine) con geolocalizzazione GPS oppure 8 città italiane di riferimento e mini-mappa con pin numerati `#1–#8`.
- **Concierge Locale**: motore di suggerimento deterministico 100% client-side con cluster semantici gastronomici e prompt rapidi.
- **Scheda dettaglio (drawer)**: vincitore in evidenza, concorrenti espandibili con link diretti a Google Maps, Apple Maps e ricerca web, deep-link `#ep=<id>` e scorciatoie da tastiera (`/` cerca, `Esc` chiudi).

## Stack tecnico

- TypeScript (strict)
- Vite
- Vanilla CSS (variable fonts & tema chiaro/scuro)
- Leaflet (Esri Canvas basemaps, nessuna API key richiesta)

## Avvio in locale

```bash
npm install
npm run dev      # sviluppo locale su http://localhost:5174
npm run build    # typecheck + build statica in dist/
npm run preview  # anteprima della build di produzione
```

## Struttura del repository

- `index.html`: entry HTML, font e shell editoriale
- `src/`: codice TypeScript, stili CSS e componenti (`mapView.ts`, `drawer.ts`, `episodes.ts`, `geo.ts`, `concierge.ts`)
- `data/4ristoranti.json`: dataset episodi (attualmente 132 puntate, 12 stagioni, 527 ristoranti)
- `geocoding.py`: script Python per arricchire le nuove location con latitudine/longitudine
- `Programma_Televisivo_con_Stagioni_clean.csv`: sorgente tabellare storica

## Aggiornamento dati

1. Aggiungi o modifica gli episodi in `data/4ristoranti.json`.
2. Se mancano coordinate per nuove location, puoi arricchirle tramite `geocoding.py` (API OpenCage) o geocodifica manuale.
3. Esegui `npm run build` per verificare i tipi e rigenerare il bundle statico.
