# Aqion VoiceAgent AI

Open Source tool to prepare a client-branded AqionVOX voice demo, place a live Retell web call, and review transcripts and leads in the browser.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Overview

Aqion VoiceAgent AI is a studio for assembling a client-specific voice demo without a database. You enter the client's public pages and knowledge, brand the page, and attach one [Retell](https://www.retellai.com/) agent ID per language. Callers use a phone-style panel. Transcripts, call records, and summary-derived leads stay in that browser.

The server only does work the browser should not do alone: fetching public pages, extracting text from uploaded documents, creating Retell web calls, reading call analysis, and sending email when SMTP is configured.

## Features

- Client name, tagline, website, Google Maps, LinkedIn, Instagram, and Facebook fields.
- Source capture through Firecrawl when `FIRECRAWL_API_KEY` is set. Without that key, the server fetches a public HTML page directly. Private and local network addresses are rejected. Redirects and non-HTML responses are reported as unavailable.
- Logo upload, primary and accent colors, up to 12 images, a pasted brief, and text extraction from PDF, DOCX, TXT, and MD uploads. The extract route also accepts CSV.
- A fixed language list (English, Arabic, Hindi, Malayalam, Tamil, German, French, Italian, Spanish, Russian, and Tagalog). Each row stores a Retell agent ID you supply. The app does not translate speech itself.
- Retell API key held in `sessionStorage` for the tab. It is sent only to this server's Retell routes and is omitted from the downloaded client JSON.
- Live web call in the phone panel: microphone permission, connect, mute, hang up, and a scrolling transcript.
- After the call, the server polls Retell for analysis. Leads are built from Retell custom analysis fields or from labeled lines in the call summary (name, company, phone, email, requirement, location). Empty or "not captured" values are dropped.
- Browser dashboard with call counts, average duration, languages used, a lead search, and call transcripts. Records are capped at 100 and stored in `localStorage`.
- Call-summary email to a recipient list. The default stored recipient is `jaferm@aqionlabs.com`. SMTP sends the message when `SMTP_HOST` and `EMAIL_FROM` are set. Otherwise the browser opens a mail draft.
- Up to three recommendation cards chosen by keyword rules on the captured text (appointments, quotes, support, property, food service, leads, and documents). If none of those terms appear, the section stays empty.
- Preview mode at `?view=demo`, which hides the builder panel.
- JSON export of the saved configuration, without the Retell API key.

## Tech stack

- React 19 and Vite 7 for the client
- Express 5 for the API and, in production, static hosting of `dist/`
- [retell-client-js-sdk](https://www.npmjs.com/package/retell-client-js-sdk) for the browser call
- Multer, pdf-parse, and Mammoth for knowledge files
- Nodemailer for optional SMTP
- Browser `localStorage` and `sessionStorage` for durable demo data and the session Retell key

`playwright` and `three` are listed in `devDependencies`. This repository does not ship a Playwright suite or a Three.js scene.

## Architecture

```mermaid
flowchart TD
  subgraph browserApp [Browser]
    Builder[Builder panel]
    Demo[Phone demo and dashboard]
    Store[localStorage and sessionStorage]
  end
  subgraph api [Express]
    Research["POST /api/client-research"]
    Extract["POST /api/knowledge/extract"]
    WebCall["POST /api/retell/web-call"]
    CallResult["POST /api/retell/call-result"]
    Email["POST /api/email-updates"]
  end
  Builder --> Research
  Builder --> Extract
  Builder --> Store
  Demo --> WebCall
  Demo --> CallResult
  Demo --> Email
  Demo --> Store
  Demo --> Sdk[retell-client-js-sdk]
  Research --> Firecrawl[Firecrawl when FIRECRAWL_API_KEY is set]
  Research --> Html[Direct public HTML fetch]
  WebCall --> Retell[Retell API]
  CallResult --> Retell
  Email --> Smtp[SMTP when configured]
  Email --> Mailto[mailto draft when SMTP is unset]
```

`GET /api/health` reports whether Firecrawl and the server-side Retell defaults are configured. It does not return secret values.

## Prerequisites

- Node.js `^20.19.0` or `>=22.12.0` (the range required by Vite 7 in this lockfile) and npm
- A modern browser
- A Retell API key and at least one Retell agent ID, if you want to place a live call
- Optional: a Firecrawl API key, and SMTP settings if you want the server to send mail
- Microphone permission for live calls. Away from localhost, the page must be served over HTTPS

## Local setup

1. Clone the repository and install dependencies.

   ```bash
   git clone https://github.com/Jaferdecodesai/AqionVoiceAgentAI.git
   cd AqionVoiceAgentAI
   npm install
   ```

2. Copy the example environment file and edit it. The app starts with the example values unset. `.env.local` overrides `.env` only when a variable is not already in the process environment.

   ```bash
   cp .env.example .env.local
   ```

   | Variable | Required | Purpose |
   | --- | --- | --- |
   | `FIRECRAWL_API_KEY` | No | Server-side Firecrawl scrape. Empty uses a direct public HTML fetch. |
   | `FIRECRAWL_API_BASE` | No | Defaults to `https://api.firecrawl.dev/v1`. |
   | `SMTP_HOST` | No | SMTP host. Mail is not sent by the server when this or `EMAIL_FROM` is empty. |
   | `SMTP_PORT` | No | Defaults to `587` in the example. |
   | `SMTP_SECURE` | No | `true` or `false`. |
   | `SMTP_USER` | No | SMTP username, when the server requires auth. |
   | `SMTP_PASS` | No | SMTP password or app password. Keep this in `.env.local`, never in git. |
   | `EMAIL_FROM` | No | From address. Required together with `SMTP_HOST` for server-side send. |
   | `AQION_NOTIFICATION_EMAIL` | No | Server fallback recipient. Defaults to `jaferm@aqionlabs.com`. |
   | `RETELL_API_KEY` | No | Server default used when the browser session does not send a key. |
   | `RETELL_AGENT_ID` | No | Server default agent ID when the request does not include one. |
   | `RETELL_API_BASE` | No | Defaults to `https://api.retellai.com`. |
   | `PORT` | No | Defaults to `5173`. |
   | `HMR_PORT` | No | Dev hot-reload port. Leave unset to use `PORT + 20000`. |
   | `VITE_EMAIL_UPDATES_URL` | No | Browser email endpoint. Defaults to `/api/email-updates`. Do not put secrets in `VITE_` variables. |

3. Start the dev server (Express plus Vite middleware).

   ```bash
   npm run dev
   ```

4. Open `http://localhost:5173`.

5. Confirm the API is up.

   ```bash
   curl http://localhost:5173/api/health
   ```

   A healthy process returns JSON with `"ok": true`.

## Usage

1. In the builder, set the client name and any public URLs, then choose **Capture & analyse sources**. Unavailable sources stay marked unavailable.
2. Upload a logo, set colors, paste a brief or upload a knowledge file, and add images if you want them on the demo page.
3. Enter a Retell API key for this tab and a Retell agent ID for each language you will demo. **Save draft** writes the configuration to `localStorage` and the key to `sessionStorage`.
4. Choose **Preview demo**, pick a language on the phone, and start a call. Allow the microphone.
5. When the call ends, the dashboard fills from Retell analysis when Retell has it. Use **Send** under call insights to email the summary or open a mail draft.
6. **Export** downloads a JSON file named from the client name. That file does not contain the Retell API key.

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on `PORT` (default 5173): API and Vite together. `npm start` is the same command. |
| `npm run dev:vite` | Vite only. API routes are not available. |
| `npm run build` | Writes the client bundle to `dist/`. |
| `npm run preview` | Serves `dist/` with Vite. API routes are not available. |
| `npm run deploy` | `npm ci --omit=dev` and then `npm run build`. |

Production: set `NODE_ENV=production` and run `npm start` after `npm run build`. The Express process serves `dist/` and the API. Hosts that load the app with CommonJS `require()` can use `server/start.cjs`, which builds `dist/` if it is missing and then imports the server. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Project structure

```
.
├── index.html                 Client entry
├── server.js                  Imports the dev server
├── server/dev-server.js       Express API, Vite middleware, production static files
├── server/load-env.js         Loads .env and .env.local without overriding existing env
├── server/start.cjs           CommonJS boot path for hosts that cannot load top-level await
├── src/App.jsx                Builder, demo, dashboard, email, recommendations
├── src/components/            Builder panel, phone, hero, dashboard, email form
├── src/lib/                   Config, storage, Retell call hook, email text
├── src/styles.css             Layout and theme
├── public/brand/              AqionLabs icon, wordmark, and brand sheet
├── public/motion/             Decorative motion graphic
├── design-system/             Design notes for this UI
├── .env.example               Tracked environment template
└── DEPLOYMENT.md              Node host notes
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, write to jaferm@aqionlabs.com as described in [SECURITY.md](SECURITY.md).

## License

This project is licensed under the [MIT License](LICENSE). It is maintained by AqionLabs (https://aqionlabs.ai).

Bundled third-party assets keep their own licenses. That includes, for example, CC BY music credits and fonts when those files are part of the tree. This repository does not bundle music or font files. Plus Jakarta Sans is loaded from Google Fonts at runtime and remains under that font’s license. npm dependencies keep the licenses recorded in `package-lock.json`.

## Credits

Built by Mohammed Jafer at AqionLabs (https://aqionlabs.ai)
