# Deploying Kachuful on Render (Free Tier)

This guide walks you step-by-step through hosting **Kachuful** for free on Render using a single GitHub repository and the included `render.yaml` Blueprint:

- **`kachuful-server`** — Node.js + Socket.IO backend (Render **Free Web Service**, **Singapore** region)
- **`kachuful-web`** — React + Vite frontend (Render **Free Static Site**)

No database or paid add-ons are used. Room state stays in memory on the Node server.

---

## 1. Put Your Project on GitHub

1. Create a free account at [github.com](https://github.com) if you don't already have one.
2. Create a new empty repository on GitHub (for example, `kachuful`), **without** adding a README, `.gitignore`, or license (this project already has them).
3. If Git isn't installed on Windows yet, download and install it from [git-scm.com/downloads](https://git-scm.com/downloads) (or run `winget install Git.Git` in PowerShell), then restart your terminal.
4. From the project root (`E:\kachuful`), initialize Git, commit, and push to `main`:

```powershell
git init
git branch -M main
git add .
git status   # double-check no .env or secret files appear
git commit -m "Prepare Kachuful for Render deployment"
git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/kachuful.git
git push -u origin main
```

> **Note:** `.gitignore` automatically excludes `node_modules`, `dist`, `.env`, and `.env.*` (while keeping `.env.example` templates).

---

## 2. Create a Free Render Account

1. Go to [dashboard.render.com](https://dashboard.render.com) and click **Sign Up**.
2. Sign up using **Continue with GitHub** (this makes connecting your repo much faster).
3. No credit card is required for the free services in `render.yaml`.

---

## 3. Deploy Using the `render.yaml` Blueprint

1. In the Render Dashboard, click **New +** → **Blueprint**.
2. Connect/authorize your GitHub account if prompted, and select your `kachuful` repository.
3. Render reads `render.yaml` automatically and shows two services to create:
   - `kachuful-server` (Web Service · Node · Free · Singapore)
   - `kachuful-web` (Static Site · Free)
4. Render will ask for two placeholder environment variables during Blueprint creation (`CLIENT_ORIGIN` and `VITE_SERVER_URL`). You don't know the final URLs yet, so:
   - Temporarily enter `https://placeholder.onrender.com` for both (we will replace them cleanly in Step 4).
5. Click **Apply** / **Create Resources** and wait for both builds to finish (~2–4 minutes).

---

## 4. Wire the Two URLs Together (Two-Pass Setup)

Because the backend CORS check needs the frontend URL and the frontend build needs the backend URL, update both environment variables once Render finishes Step 3:

1. Open **`kachuful-server`** in the Render Dashboard and copy its URL from the top left (for example: `https://kachuful-server.onrender.com`, no trailing slash).
2. Open **`kachuful-web`** in the Render Dashboard and copy its URL from the top left (for example: `https://kachuful-web.onrender.com`, no trailing slash).
3. Configure **`kachuful-server`**:
   - Go to **Environment** → edit `CLIENT_ORIGIN` → set it to your Static Site URL:
     `https://kachuful-web.onrender.com`
   - Click **Save Changes** (Render automatically restarts `kachuful-server`).
4. Configure **`kachuful-web`**:
   - Go to **Environment** → edit `VITE_SERVER_URL` → set it to your server Web Service URL:
     `https://kachuful-server.onrender.com`
   - Click **Save Changes**.
   - **Important:** Vite embeds `VITE_SERVER_URL` at *build time*, not runtime. Click **Manual Deploy** → **Deploy latest commit** on `kachuful-web` so the static bundle picks up the new `VITE_SERVER_URL`.
5. Verify the server health endpoint in your browser:
   Open `https://kachuful-server.onrender.com/healthz` — you should see `{"ok":true,"version":"..."}`.

---

## 5. Test Live with Two Phones

1. On Phone A (using **mobile data**), open `https://kachuful-web.onrender.com`.
   - If the free server was asleep, you'll see an inline **"Starting server… this can take up to a minute"** notice near Create/Join while `/healthz` wakes it up.
2. Enter a name and tap **Create Private Room**, then share the 5-character code or invite link (`/?room=CODE`).
3. On Phone B (using **Wi-Fi**), open the invite link or enter the room code and tap **Join**.
4. Confirm both players appear in the lobby, test chat, start a 2-player game, bid, and play a trick.

---

## 6. Run the Automated Smoke Test Against Live Render

From your computer (`E:\kachuful`), verify `/healthz`, Socket.IO WebSocket connectivity, room creation, room join, and `room:state` sync against your live backend:

**PowerShell:**
```powershell
$env:SERVER_URL="https://kachuful-server.onrender.com"
npm run smoke-test
```

**macOS / Linux bash:**
```bash
SERVER_URL=https://kachuful-server.onrender.com npm run smoke-test
```

You should see `/healthz OK`, room creation/join, and `[smoke-test] PASS`.

---

## 7. Updating the Game Later

Both Render services have **auto-deploy enabled on `main`**:

```powershell
git add .
git commit -m "Describe your change"
git push origin main
```

Render will automatically rebuild and deploy any service affected by the push.

> **Wait until no match is running before pushing to `main`!**
> Deploying `kachuful-server` restarts the Node process. Connected clients see a toast notification and outdated tabs see a non-blocking **"New version available, tap to refresh"** banner on Home, Lobby, and Scoreboard screens, **but all active in-memory rooms are lost on server restart.**

---

## 8. Optional: Add Your Own Custom Domain (Free)

If you own a domain (e.g. `kachuful.yourdomain.com`):

1. In Render → **`kachuful-web`** → **Settings** → **Custom Domains** → **Add Custom Domain**.
2. Add the DNS record Render displays at your domain registrar:
   - For a subdomain (`play.yourdomain.com`): add a **CNAME** pointing `play` → `<your-site>.onrender.com`.
   - For an apex/root domain (`yourdomain.com`): add the **ALIAS / ANAME** or **A** record IP that Render gives you.
3. Render automatically provisions a free Let's Encrypt HTTPS certificate once DNS propagates.
4. **Update `CLIENT_ORIGIN` on `kachuful-server`** to include your custom domain (comma-separated if keeping the `.onrender.com` URL too):
   ```text
   https://play.yourdomain.com,https://kachuful-web.onrender.com
   ```
5. (Optional) You can also add a custom API subdomain like `api.yourdomain.com` to `kachuful-server`, then update `VITE_SERVER_URL` on `kachuful-web` and re-run **Manual Deploy**.

---

## 9. Troubleshooting

| Problem | Likely Cause | Fix |
|---|---|---|
| **CORS blocked** in browser console (`Access-Control-Allow-Origin` error) | `CLIENT_ORIGIN` on `kachuful-server` doesn't match the frontend URL exactly (e.g. trailing `/`, `http` vs `https`, or missing custom domain). | Set `CLIENT_ORIGIN` to exact comma-separated origins without trailing slashes (e.g. `https://kachuful-web.onrender.com`) and save. |
| **WebSocket fails to connect** or stays on "Connecting to server…" | `VITE_SERVER_URL` is wrong, missing `https://`, or has a trailing slash, OR server is still sleeping/failing startup. | Verify `https://<server>.onrender.com/healthz` returns 200 OK; check `VITE_SERVER_URL` on `kachuful-web` and trigger a manual rebuild. |
| **Blank page or 404 on refresh** (`/?room=ABCDE` or `/anything`) | Static site SPA rewrite rule missing. | Confirm `kachuful-web` has Rewrite rule `/* -> /index.html` in Render **Redirects/Rewrites** (defined in `render.yaml`). |
| **Long cold start (30–50 seconds)** on first visit | Normal behavior of Render Free Web Services after 15 minutes of inactivity. | Wait for the inline *"Starting server… this can take up to a minute"* message to clear; once awake, gameplay is instant. |
| **Changed env var on `kachuful-web` had no effect** | `VITE_*` env vars are compiled into the static JS bundle during `vite build`. | Go to `kachuful-web` → **Manual Deploy** → **Deploy latest commit**. |
| **Game disappeared mid-match** ("The server restarted and the game was lost.") | Free server restarted/deploys/crashed, wiping in-memory room state. | Create a new room and rejoin; avoid pushing updates during active matches. |
| **Push to `main` kicked players mid-game** | Auto-deploy restarted `kachuful-server` while friends were playing. | Ask players first before pushing to `main`, or disable Auto-Deploy temporarily during tournaments. |

---

## 10. Render Free Tier Limits & Keep-Warm Trade-Off

- **Free Web Service (`kachuful-server`):**
  - **750 free instance hours per month** across all free Web Services in your account.
  - Spins down automatically after **15 minutes without inbound HTTP/WebSocket traffic** (active games stay alive because Socket.IO heartbeats keep traffic flowing).
  - First request after sleeping takes **~30–50 seconds** to cold-boot.
  - Ephemeral memory & disk — restarting clears all active rooms.
- **Free Static Site (`kachuful-web`):**
  - **100 GB/month** free outbound bandwidth (plenty for static assets and card PNGs), always-on CDN, zero cold start.

### Optional Keep-Warm Cron (and Its Trade-Off)
If you want instant loads during a scheduled game night, you can point a free uptime monitor (such as cron-job.org or UptimeRobot) to `GET https://kachuful-server.onrender.com/healthz` every **10–14 minutes**.
- **Pro:** Prevents the 15-minute sleep while enabled, so friends don't wait 30–50s.
- **Trade-off:** Keeping the service awake 24/7 uses **720–744 hours/month**, nearly all of your **750 free hours/month** quota. Only enable a pinger on days/hours when you play (or if `kachuful-server` is the only free Web Service on your Render account).
