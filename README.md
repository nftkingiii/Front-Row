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

### On the Azure server

Front Row can share the Azure server that runs the Telegraph miners. It runs as its own service, so it can't touch them. It serves everything from the root of its address (`/api`, `/files`, the pages), so it needs its own hostname rather than a path like `/front-row` under the miners' address.

1. Check there's room and pick a free port. Run `free -m` and `ss -ltn`. Front Row needs about 300 MB of memory. These steps use port `8790`.
2. On your PC, build it and pack what the server needs:
   ```bash
   git pull && npm ci && npm run build
   tar -czf front-row.tar.gz package.json package-lock.json dist dist-server
   ```
   Then copy `front-row.tar.gz` to `~/up/` on the server, the same way as the miners' packages.
3. On the server, unpack it, install, and make a folder for its data:
   ```bash
   sudo useradd --system --no-create-home front-row || true
   sudo mkdir -p /srv/front-row/app /var/lib/front-row
   sudo tar -xzf ~/up/front-row.tar.gz -C /srv/front-row/app
   cd /srv/front-row/app && sudo npm ci --omit=dev --no-audit --no-fund
   sudo chown -R front-row: /var/lib/front-row
   ```
4. Make its settings file. Leave the Clothsy key out for now, so it runs in demo mode:
   ```bash
   sudo install -m 600 /dev/null /etc/front-row.env
   sudo tee /etc/front-row.env >/dev/null <<'EOF'
   PORT=8790
   DATA_DIR=/var/lib/front-row
   PUBLIC_BASE_URL=https://YOUR-FRONT-ROW-HOSTNAME
   EOF
   ```
5. Add a service at `/etc/systemd/system/front-row.service`:
   ```ini
   [Unit]
   Description=Front Row
   After=network-online.target

   [Service]
   User=front-row
   WorkingDirectory=/srv/front-row/app
   EnvironmentFile=/etc/front-row.env
   ExecStart=/usr/bin/env node dist-server/server/index.js
   Restart=always
   MemoryMax=600M

   [Install]
   WantedBy=multi-user.target
   ```
   Then `sudo systemctl daemon-reload && sudo systemctl enable --now front-row`. It needs Node 22 or newer. If `node -v` shows older, point `ExecStart` at a newer Node on the server.
6. Give it a hostname. A free one that needs no account is `front-row.A-B-C-D.sslip.io`, where `A-B-C-D` is the server's public IP with dashes. Point the server's web front at the port. If that's Caddy, add this to the Caddyfile and run `sudo systemctl reload caddy`:
   ```
   front-row.A-B-C-D.sslip.io {
       reverse_proxy 127.0.0.1:8790
   }
   ```
   Caddy gets the HTTPS certificate by itself and passes the live board's stream through as it is. Ports 80 and 443 are already open for the miners. Put the same hostname in `PUBLIC_BASE_URL` and restart Front Row, so the QR codes point to it.
7. Check it: `curl https://front-row.A-B-C-D.sslip.io/api/health` should show `"mode":"mock"`. Open the address and try the sample show.
8. When the Clothsy key arrives, add `CLOTHSY_API_KEY=...` to `/etc/front-row.env` on the server yourself, then `sudo systemctl restart front-row`. The health check then shows `"mode":"live"`. The key stays on the server and never goes in the repo.

To update later, rebuild on your PC, copy the new package over, unpack it into `/srv/front-row/app`, run `npm ci --omit=dev` there and restart the service. Data in `/var/lib/front-row` stays.

Vercel's serverless functions don't fit as is: they stop after each request, so the queue and the board stream would cut off, and their disk is wiped. Running there would mean moving storage to Vercel Blob and a Redis store, and replacing the queue and the stream with polling.

## Privacy

Guests must confirm they are over 18 and agree before their photo is sent. The photo is deleted from Front Row as soon as the try-on finishes, and every result carries a visible "AI-generated try-on" caption, in the reveal, the kept looks and the runway.
