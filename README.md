# MySecurity

Keeps your Blink cameras in step with your SimpliSafe alarm, records every change on both, and shows you when the two disagree.

- **Sync:** when SimpliSafe goes to Home or Away, the Blink networks you choose are armed. When it goes Off, they are disarmed.
- **History:** every SimpliSafe and Blink state change, what caused it (sync, MySecurity, or something outside it), and every arm/disarm attempt with its result and latency.
- **Drift detection:** a mismatch is recorded whenever Blink doesn't match SimpliSafe for more than 90 seconds, with the likely cause (Blink rejected the change, Blink was changed by hand, sync was off, or the bridge was offline).
- **Manual control:** set SimpliSafe to Off/Home/Away and arm or disarm each Blink network from the dashboard.

## How it fits together

```
web (Solid) ──▶ api (NestJS + Postgres) ◀── bridge (Docker, at home) ──▶ SimpliSafe + Blink
```

SimpliSafe and Blink only accept requests from home internet connections, not from servers. So every request to them is made by a small **bridge** running in Docker on a computer at home.

- You enter your Blink sign-in and connect SimpliSafe in the web app. The API stores the credentials encrypted and hands them only to your bridge, which keeps them in memory.
- The bridge polls both systems every few seconds (10 by default), applies the sync rule itself, and reports states, actions and refreshed tokens back to the API.
- The API keeps the history, detects mismatches, and queues commands from the web (manual control, the Blink 2FA PIN, the SimpliSafe login code) for the bridge to run.
- Because the sync rule runs on the bridge, Blink still follows SimpliSafe if the API is down. The bridge holds on to its arm/disarm results and reports them once the API is back. Only the latest state of each system is reported, so changes in between are not recorded.

| Path              | What                                                                     |
| ----------------- | ------------------------------------------------------------------------ |
| `apps/api`        | NestJS API on Bun, Postgres via drizzle                                  |
| `apps/web`        | Solid + Vite web app                                                     |
| `packages/bridge` | The bridge: SimpliSafe and Blink clients, sync rule, install scripts     |
| `packages/shared` | Types and zod schemas shared by all three, including the bridge protocol |

## Run it locally

You need [Bun](https://bun.sh), Docker, and a [Discord application](https://discord.com/developers/applications) for sign-in, with `http://localhost:5174/auth/callback` added as an OAuth2 redirect.

```sh
bun install
cp apps/api/.env.example apps/api/.env   # fill in DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET
cp apps/web/.env.example apps/web/.env
bun run db:up                            # Postgres on 127.0.0.1:5434
bun run dev:start                        # API on :3001 and web on :5174 under pm2
```

Then sign in, go to **Settings → Bridge → Install Bridge…**, and run the command it shows. To run your local bridge source instead of the published one, set `BRIDGE_PATH` in `apps/api/.env` to the absolute path of `packages/bridge`.

## Connecting your accounts

1. **Install the bridge** from Settings and wait for it to show as online.
2. **Blink:** enter your email and password. If Blink sends you a PIN, enter it when Settings asks.
3. **SimpliSafe:** open the login link Settings gives you and sign in. SimpliSafe then tries to open its app, which fails in a browser. Copy the address it tried to open (starts with `com.simplisafe.mobile://`) and paste it back into Settings.
4. **Sync:** choose which Blink networks follow SimpliSafe. All are selected when first found.

SimpliSafe has no public API. This uses the same sign-in the SimpliSafe app uses ([simplipy](https://github.com/bachya/simplisafe-python), as used by Home Assistant), so it can break if SimpliSafe changes it.

## Bridge

```sh
docker logs -f security-bridge   # see what it's doing
docker rm -f security-bridge     # uninstall
```

It restarts with Docker. On macOS/Windows, turn on **Docker Desktop → Settings → General → Start Docker Desktop when you sign in**. On Linux, run `sudo systemctl enable docker`.

Each account runs one bridge. Installing a new one disconnects the old one. If the logs say **"Bridge token was rejected"**, the bridge was removed or replaced in Settings: install it again.

## Development

```sh
bun test            # bridge + API tests; the API tests need the database from `bun run db:up`
bun run typecheck
bun run lint        # eslint + knip
```

The API tests use a separate `security_test` database. Create it once:

```sh
docker compose --env-file apps/api/.env exec db psql -U security -d security -c 'create database security_test'
```

Migrations run automatically when the API starts. `bun run db:create <name>` adds a new one, and `bun run db:revert` undoes the last.
