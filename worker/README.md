# Polls server setup

The Polls page needs a small backend to store polls and votes. This sets one up on
Cloudflare's free plan entirely in the web dashboard (no installs). About 10 minutes.

## 1. Create the database

1. Sign in at <https://dash.cloudflare.com> (a free account is fine).
2. **Storage & Databases → D1 SQL Database → Create**. Name it `league-vault-polls`.
3. Open the database → **Console**, paste everything in [`schema.sql`](schema.sql), and run it.

## 2. Create the worker

1. **Compute (Workers) → Workers & Pages → Create → Create Worker** (start from "Hello World").
   Name it `league-vault-polls` and deploy.
2. **Edit code**, replace everything with the contents of [`worker.js`](worker.js), and **Deploy**.
3. **Settings → Bindings → Add → D1 database**: variable name `DB`, database `league-vault-polls`.
4. **Settings → Variables and Secrets → Add**, type **Secret**, twice:
   - `ADMIN_KEY`: your commissioner passcode (make it long; only you need it).
   - `PIN_SECRET`: any long random string. Team PINs are derived from it, so changing it
     later changes every PIN.
5. Copy the worker's address, like `https://league-vault-polls.<you>.workers.dev`.

## 3. Point the site at it

Add the address to [`content/league.json`](../content/league.json):

```json
"pollsApi": "https://league-vault-polls.<you>.workers.dev"
```

Then on the site: **Polls → Commissioner tools**, enter your passcode, **Show team PINs**,
and send each manager their PIN privately.

## Trying it without a server

In the browser console on the site run `localStorage.setItem('lv:pollsMock', '1')` and reload.
The worker then runs inside the page with a local test database (passcode `admin`).
Remove it with `localStorage.removeItem('lv:pollsMock')`.
