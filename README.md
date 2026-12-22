# Front Row

Runway try-on for small designers. A designer adds the looks from a show and gets a QR code for each one. A guest scans it, adds a photo of themselves, sees the look on them, and reserves it. The designer watches demand on a live board.

Built for Hack the Fashion Global'26, Try-On Commerce track, on the Clothsy try-on API.

## Run it

```bash
npm install
npm run dev        # app on http://localhost:5173, API on :8787
npm test
npm run build && npm start   # production, one server on $PORT
```

## Pages

- `/` is one screen with a **Try Front Row** button. It opens the fitting room on a ready-made sample show with seven looks. Each visitor gets their own copy, and the same one when they come back.
- `/open` is where a designer opens a show of their own.
- The studio has the guest link with a copy button, a QR code for each look, and the demand board. The board counts looks tried on our AI models beside guests' own try-ons.

## Sample looks and model

The studio offers "Try it with seven sample looks" on an empty show: four womenswear and three menswear. The fitting room has two house models, Female and Male, for guests who'd rather not use a selfie. When a house model wears one of their own sample looks, the reveal shows ready-made photos with preset poses (standing, walking, posing) and the back, and spends no Clothsy try-on. A guest's own photo always gets a live try-on. All of these images are AI-generated (see `public/samples/README.md`).

## Clothsy key

With no key the app runs in demo mode: every screen works, and try-ons return a clearly labelled stand-in image from a built-in copy of the Clothsy API, so no credits are spent. With a key, the result also shows how long Clothsy took. Demo mode never shows a time to guests, because its wait is made up.

To go live, set the key on the server and restart. Nothing else changes.

```bash
CLOTHSY_API_KEY=your-key npm start
```

The key is read only on the server and is never sent to the browser. See `.env.example` for the other settings (`PUBLIC_BASE_URL` for QR links, `DATA_DIR` for storage, `TRYON_MODE=mock` to force demo mode).

## Deploy

Front Row is one long-running Node server. It keeps a fitting-room queue in memory (to stay under Clothsy's 12 starts a minute), saves looks and try-on results to disk (Clothsy result links expire after 24 hours), and streams the live demand board. So it needs a host that keeps the process running and gives it a disk, such as Railway, Render or Fly.io.

1. Build command `npm run build`, start command `npm start`. The server listens on `PORT`.
2. Attach a persistent volume and set `DATA_DIR` to its mount path, for example `/data`.
3. Set `PUBLIC_BASE_URL` to the site's address, so the QR codes point to it.
4. When the key arrives, add `CLOTHSY_API_KEY` as a secret variable and redeploy.

Vercel's serverless functions don't fit as is: they stop after each request, so the queue and the board stream would cut off, and their disk is wiped. Running there would mean moving storage to Vercel Blob and a Redis store, and replacing the queue and the stream with polling.

## Privacy

Guests must confirm they are over 18 and agree before their photo is sent. The photo is deleted from Front Row as soon as the try-on finishes, and every result carries a visible "AI-generated try-on" caption, in the reveal, the kept looks and the runway.
