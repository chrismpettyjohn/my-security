# MySecurity

Keeps your Blink cameras in step with your SimpliSafe alarm, records every change on both, and shows you when the two disagree.

- **Sync:** when SimpliSafe goes to Home or Away, the Blink networks you choose are armed. When it goes Off, they are disarmed.
- **History:** every SimpliSafe and Blink state change, what caused it (sync, MySecurity, or something outside it), and every arm/disarm attempt with its result and latency.
- **Drift detection:** a mismatch is recorded whenever Blink doesn't match SimpliSafe for more than 90 seconds, with the likely cause (Blink rejected the change, Blink was changed by hand, sync was off, or the bridge was offline).
- **Manual control:** set SimpliSafe to Off/Home/Away and arm or disarm each Blink network from the dashboard.

## How it fits together

```
web (React) ◀─ws─▶ api (NestJS + Postgres) ◀─mqtt─▶ bridge (Docker, at home) ──▶ SimpliSafe + Blink
```

SimpliSafe and Blink only accept requests from home internet connections, not from servers. So every request to them is made by a small **bridge** running in Docker on a computer at home.

- The bridge signs in to Blink and SimpliSafe from your home connection. The API stores only the resulting tokens, encrypted, and hands them only to your bridge, which keeps them in memory. Passwords are never stored.
- The bridge keeps a live connection to the API: MQTT over a WebSocket at `/mqtt`, signed in with its bridge token. Commands from the web (manual control and the sign-in steps), settings and credential changes reach it the moment they're made, instead of at its next check-in.
- The bridge still polls SimpliSafe and Blink every few seconds (10 by default), since neither tells it about changes (SimpliSafe's event socket wakes it early). It applies the sync rule itself and reports states, actions and refreshed tokens back over the same connection.
- The API keeps the history and detects mismatches. Browsers get a WebSocket at `/ws` that only says *what* changed (status, a command finishing, notifications), and the page refetches it, so the dashboard updates as things happen without polling.
- Because the sync rule runs on the bridge, Blink still follows SimpliSafe if the API is down. The bridge holds on to its arm/disarm results and reports them once it reconnects. Only the latest state of each system is reported, so changes in between are not recorded.
- Bridges installed before the live connection still check in over HTTP (`/bridge/sync`) and update themselves to the new agent.

Behind a reverse proxy, forward WebSocket upgrades on `/mqtt` and `/ws` to the API.

| Path              | What                                                                     |
| ----------------- | ------------------------------------------------------------------------ |
| `apps/api`        | NestJS API on Bun, Postgres via drizzle                                  |
| `apps/web`        | React + Vite web app, installed to the Home Screen                       |
| `packages/bridge` | The bridge: SimpliSafe and Blink clients, sync rule, install scripts     |
| `packages/shared` | Types and zod schemas shared by all three, including the bridge protocol |

## Run it locally

You need [Bun](https://bun.sh) and Docker.

```sh
bun install
cp apps/api/.env.example apps/api/.env   # set EMAIL_ADDRESS; see below for email and push
cp apps/web/.env.example apps/web/.env   # VITE_DISABLE_INSTALL_GATE=true lets you use a normal tab
bun run generate:vapid                   # Web Push keys, written to apps/api/.env
bun run db:up                            # Postgres on 127.0.0.1:5434
bun run db:migrate
bun run dev:start                        # API on :3001 and web on :5174 under pm2
```

Then register, go to **Settings → Bridge → Install Bridge…**, and run the command it shows. To run your local bridge source instead of the published one, set `BRIDGE_PATH` in `apps/api/.env` to the absolute path of `packages/bridge`.

### Email and notifications

- **Email** (password links) goes through [Resend](https://resend.com). Set `RESEND_API_KEY`, and an `EMAIL_ADDRESS` on a domain you've verified there (`EMAIL_NAME` is the sender name; quote it if it has spaces). Without a key, the API logs each email and its link instead, which is enough for local dev.
- **Notifications** are Web Push, signed with a VAPID key pair: browsers get the public key when they subscribe, and push services only deliver pushes signed with the matching private key, so keep that one secret. `bun run generate:vapid` makes the pair and writes it to `apps/api/.env` (it won't overwrite existing keys: new ones switch notifications off on every device). Without keys, alerts only appear in the in-app Notifications list.

People who signed in with Discord before have no password. They choose **Forgot password** on the sign-in page and use the same email Discord had; the link sets their password.

### Installing the app

MySecurity only runs installed to the Home Screen (or Dock / app list on a computer); in a browser tab it shows how to install it. That's the only way an iPhone delivers push notifications, and on iOS the installed app doesn't share sign-in with Safari, so you sign in inside the app.

- **iPhone / iPad:** iOS 16.4 or later. Safari → Share → **Add to Home Screen**.
- **Android, Chrome, Edge:** the **Install** button, or **Install app** in the browser menu.
- **Mac Safari:** File → **Add to Dock**.
- Firefox on a computer can't install web apps; use Chrome, Edge or Safari.

Notifications appear like any app's, on the lock screen and with a badge, but iOS doesn't let a web app break through Silent mode or Focus.

To test on a phone, both the web app and the API need HTTPS. Run a tunnel to each (for example `cloudflared tunnel --url http://localhost:5174` and the same for `:3001`), then set `WEB_URL` in `apps/api/.env` and `VITE_API_URL` in `apps/web/.env` to the tunnel addresses and restart.

## Connecting your accounts

1. **Install the bridge** from Settings and wait for it to show as online.
2. **Blink:** enter your email and password. The bridge signs in from your home connection, the same way the Blink app does. If Blink texts or emails you a code, enter it when Settings asks. Your password is used for that one sign-in and then wiped. Only the resulting tokens are stored.
3. **SimpliSafe:** the same as Blink: enter your email and password, then the code SimpliSafe texts you. The bridge steps through SimpliSafe's login pages itself, which avoids the browser problems that break SimpliSafe's login page for many people. If SimpliSafe shows a captcha or a step the bridge doesn't know, choose **Sign in with your browser instead**. That way needs Chrome's JavaScript Console to copy the `com.simplisafe.mobile://…?code=` address; Settings walks you through it.
4. **Sync:** choose which Blink networks follow SimpliSafe. All are selected when first found.

Neither vendor has a public API. These use the same sign-ins as the vendors' apps, so they can break if SimpliSafe or Blink change them:

- SimpliSafe follows [simplipy](https://github.com/bachya/simplisafe-python) 2026.09.0, as used by Home Assistant.
- Blink follows [blinkpy](https://github.com/fronzbot/blinkpy)'s OAuth v2 flow.

Both sign-ins run on the bridge: Blink's login page only works inside the Blink app, and SimpliSafe's has been failing in browsers since mid-2026 ([home-assistant/core#178577](https://github.com/home-assistant/core/issues/178577)).

## Bridge

```sh
docker logs -f security-bridge   # see what it's doing
docker rm -f security-bridge     # uninstall
```

It restarts with Docker. On macOS/Windows, turn on **Docker Desktop → Settings → General → Start Docker Desktop when you sign in**. On Linux, run `sudo systemctl enable docker`.

Each account runs one bridge. Installing a new one disconnects the old one. If the logs say **"Bridge token was rejected"**, the bridge was removed or replaced in Settings: install it again.

## Development

```sh
bun run typecheck
bun run lint        # eslint + knip
```

Migrations run automatically when the API starts. `bun run db:create <name>` adds a new one, and `bun run db:revert` undoes the last.
