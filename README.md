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

## Sample looks and model

The studio offers "Try it with seven sample looks" on an empty show: four womenswear and three menswear. The fitting room has two house models, "Use her" and "Use him", for guests who'd rather not use a selfie. When a house model wears one of their own sample looks, the reveal shows ready-made photos with preset poses (standing, walking, posing) and the back, and spends no Clothsy try-on. A guest's own photo always gets a live try-on. All of these images are AI-generated (see `public/samples/README.md`).

## Clothsy key

With no key the app runs in demo mode: every screen works, and try-ons return a clearly labelled stand-in image from a built-in copy of the Clothsy API, so no credits are spent.

To go live, set the key on the server and restart. Nothing else changes.

```bash
CLOTHSY_API_KEY=your-key npm start
```

The key is read only on the server and is never sent to the browser. See `.env.example` for the other settings (`PUBLIC_BASE_URL` for QR links, `DATA_DIR` for storage, `TRYON_MODE=mock` to force demo mode).

## Privacy

Guests must confirm they are over 18 and agree before their photo is sent. The photo is deleted from Front Row as soon as the try-on finishes, and every result carries the caption "AI-generated try-on. The real fit may differ."
