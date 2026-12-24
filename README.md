# ManaMat — Manual MTG Online Tabletop

A manual Magic: The Gathering online tabletop web app built with **React + Vite + TypeScript** and a lightweight **Node + Express + WebSocket** server. Zero rules engine — play cards, tap, drag, stack, flip, add counters, spawn tokens, and track life just like paper Magic on a shared mat.

## Features

- **Card Photo Scanner (100% Free & Key-less)**
  - Live webcam / mobile rear camera with MTG card & title-bar alignment guide (press `Space` to capture).
  - Multi-photo drag-and-drop upload with adjustable crop margin.
  - Targeted in-browser **Tesseract.js** OCR (grayscale + adaptive contrast + dark-frame inversion fallback) paired with **Scryfall** fuzzy matching, instant quick-fix search, alternate art/edition switcher, and raw-photo custom card fallback.
- **Deck Builder & Importers**
  - **Built-in Official Precon Browser**: Browse 600+ official Wizards preconstructed decks (Commander, Starter, Challenger, etc. via MTGJSON) plus 6 instant offline-ready built-in Starter & Commander precons.
  - **Direct URL Import**: Paste deck links from **Archidekt**, **Moxfield**, **MTGGoldfish**, **Scryfall**, or raw `.txt` URLs.
  - **Paste Decklist**: Parses Arena, MTGO, Moxfield, Archidekt, and MTGGoldfish formats with Commander & Sideboard sections.
  - **Scryfall Live Search & Local Storage**: Decks persist in browser storage with `.manamat.json` export/import and text export.
- **Manual Online Tabletop (Solo + 2–4 Player Rooms)**
  - Shareable 6-character room codes & direct `?room=CODE` invite links (Commander 40 life & 1v1 20 life presets).
  - **Click to Tap/Untap**, freeform drag-and-drop, marquee box multi-select, double-faced card Transform/Flip, Morph/Cloak face-down (hidden from opponents), counters (`+1/+1`, `-1/-1`, Loyalty, custom), notes/P-T tags, Clone, Z-order Front/Back, Give Control.
  - **All Zones**: Private Hand (with Reveal Card / Reveal Hand), Library (Draw, Shuffle, Mulligan, Scry/Peek Top N, Private Search, Mill, Impulse Exile, Reveal Top Card), Battlefield, Graveyard, Exile, and Command Zone with manual Commander Tax.
  - **Tabletop Utilities**: Official Scryfall Token Search + Custom Token Maker, Life/Poison/Energy/Experience/Storm/Monarch/Initiative/Commander Damage tracker, Floating Mana Pool (`W U B R G C`), Dice (`d4`–`d20`) & Coin Flipper, High Roll for 1st Player, Glowing Targeting Arrows (`Alt` + Drag), Manual Phase Strip, Hover Card Inspector Loupe, and live Table Log & Chat.

## Running Locally

```bash
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Backend HTTP + WebSocket server: `http://localhost:3001`

### Production Build & Single-Server Start

```bash
npm run build
npm start
```

## Deploy Free on Render

This repository includes a `render.yaml` Blueprint configured for Render's free Node web service (HTTPS + WebSockets on one URL):

1. Push this folder to a GitHub repository.
2. Go to [render.com](https://render.com) → **New → Blueprint** (or **New → Web Service**).
3. Select your repository — Render automatically picks up `render.yaml`:
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Wait ~2 minutes for the build, then share your `https://<your-app>.onrender.com` URL!

## License

Dedicated to the public domain under **CC0 1.0 Universal** — see [LICENSE](./LICENSE). Card data and imagery are loaded dynamically from [Scryfall](https://scryfall.com) and [MTGJSON](https://mtgjson.com) and remain subject to Wizards of the Coast's Fan Content Policy.
