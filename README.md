# Orbit - a free trading journal for Match-Trader accounts

Orbit reads your closed trades straight from your **Match-Trader** account, keeps them in **your own** free database, and gives you
a journal, analytics and prop-firm rule tracking on top. No CSV uploads, no copy-pasting, no browser extension.

**Try it first (sample data only):** <https://jamimmehdi.github.io/orbit-trading-journal/demo/>

![Overview](docs/screenshots/overview.png)

| Accounts | Trade log |
| --- | --- |
| ![Accounts](docs/screenshots/accounts.png) | ![Trade log](docs/screenshots/trades.png) |
| **Analytics** | **Daily journal** |
| ![Analytics](docs/screenshots/analytics.png) | ![Daily journal](docs/screenshots/journal.png) |

<p>
  <img src="docs/screenshots/mobile-overview.png" width="260" alt="Overview on a phone">
  &nbsp;
  <img src="docs/screenshots/mobile-trades.png" width="260" alt="Trade log on a phone">
</p>

All screenshots use invented sample data.

## What you get

- **Automatic trade import** from the official Match-Trader Trader API, with a **live sync** while the app is open (every 10 seconds, with a visible countdown).
- **One account at a time:** pick an account, and Overview, Trade log, Analytics and Journal all show just that account. Phases of the same challenge can be linked into one journey.
- **Prop-firm rule tracker:** set the profit target, max daily loss and max total loss once, and see how much room is left.
- **Analytics:** profit factor, expectancy, win rate, drawdown, results by symbol, weekday and hour, streaks, and more.
- **Daily journal:** plan, rules check, review and mood for each day, plus notes, tags and emotions on every trade.
- **Phone friendly:** works as an installable app (PWA) on iOS and Android.
- **You own the data:** it lives in your Supabase project. Download a full JSON backup any time.
- **Token health:** Orbit warns you before a Match-Trader token expires and lets you reconnect in one step.

## How it works

```
Match-Trader  <--read-only token--  Supabase Edge Function "mt-sync"  -->  your database  -->  Orbit (your web page)
```

Match-Trader's API does not allow calls from web pages, and an API token must never sit in a browser. So a small function in **your own Supabase project**
makes the calls: it keeps each token encrypted, reads your closed trades and balance, and writes them to your tables.
Orbit itself is a static web page hosted free on GitHub Pages. Everything is private to you.

**What it costs: nothing.** GitHub Pages, Supabase's free plan and the Match-Trader API are all free for this use.

## Before you start

You need:

- A **GitHub** account (free).
- A **Supabase** account (free): <https://supabase.com>.
- A **Match-Trader** trading account where **API Access** is available (find it in the platform's menu). Please check that your broker or prop firm allows API access.

Setup takes about 20 minutes, once. Tip: keep a text file open while you work, because you will copy a few values between pages.

## Setup, step by step

### 1. Fork this repository

On the repository page click **Fork** (top right), then **Create fork**. This gives you your own copy under your GitHub account.

> Your fork must be **public** so GitHub Pages works on a free account. That is fine: your trades are never stored in the repository, only in your Supabase project.

### 2. Create a Supabase project

1. Sign in at <https://supabase.com> and click **New project**.
2. Pick a name (for example `orbit`), choose a **strong database password** (save it in your password manager), pick the region closest to you, and choose the **Free** plan.
3. Click **Create new project** and wait about two minutes until it finishes setting up.

### 3. Create the database tables

1. In your Supabase project open **SQL Editor** (left menu) and click **New query**.
2. Open [`supabase/setup.sql`](supabase/setup.sql) from this repository, copy everything, paste it into the editor and click **Run**.
3. You should see "Success. No rows returned". It is safe to run again later.

### 4. Copy your Project URL and public key

You need two values from Supabase for the web page:

1. Open **Project Settings** (the gear icon, bottom of the left menu), then **API Keys** (older projects: **API**). The exact names change a little between dashboard versions. The **Connect** button at the top of the dashboard shows the same values.
2. Copy the **Project URL**. It looks like `https://abcdefghijkl.supabase.co`. If you only see a longer address ending in `/rest/v1/`, that works too.
3. Copy the **publishable** key (it starts with `sb_publishable_`). On older projects this is the **anon public** key, a long string starting with `eyJ`.

> **Never use the `secret` or `service_role` key** anywhere in the web page or in GitHub. The publishable (anon) key is designed to be public and is safe, because row-level security in `setup.sql` locks every row to its owner.

### 5. Deploy the sync function

1. In Supabase open **Edge Functions** (left menu) and click **Deploy a new function**, then **Via Editor**.
2. Select everything in the editor, delete it, and paste the full contents of [`supabase/functions/mt-sync/index.ts`](supabase/functions/mt-sync/index.ts).
3. Set the **Function name** (bottom of the page) to exactly `mt-sync`.
4. Click **Deploy function**.
5. Open the function you just created, go to its **Details** tab (it may be called **Settings**), find **Verify JWT with legacy secret**, switch it **off**, and click **Save changes**. The function checks your sign-in itself, and projects with the newer keys can reject valid logins if this is on.

### 6. Add the encryption secret

The function encrypts each API token before storing it. It needs a secret key for that, which only the function can read.

1. Make up a long random value (at least 16 characters). On Windows PowerShell this prints one:

   ```powershell
   -join ((48..57 + 97..122) | Get-Random -Count 40 | ForEach-Object { [char]$_ })
   ```

   On macOS or Linux: `openssl rand -hex 24`
2. In Supabase open **Edge Functions**, then **Secrets**, and click **Add new secret**.
3. Name: `TOKEN_ENCRYPTION_KEY`. Value: the random text. Save.

> Keep a copy of this value in your password manager. If you lose it, stored tokens can't be decrypted and you would just reconnect your accounts with new tokens. Your trades and journal are not affected.

### 7. Tell your GitHub fork about Supabase and turn on the page

In **your fork** on GitHub:

1. Open **Settings**, then **Secrets and variables**, then **Actions**, then the **Variables** tab (not Secrets).
2. Click **New repository variable** and add two variables:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | your Project URL from step 4 |
   | `VITE_SUPABASE_ANON_KEY` | your publishable (anon) key from step 4 |

3. Open **Settings**, then **Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Open the **Actions** tab. GitHub switches workflows off on new forks, so click **I understand my workflows, go ahead and enable them**.
5. In the left list choose **Deploy to GitHub Pages**, click **Run workflow**, then **Run workflow** again. Wait for the green tick (about a minute).
6. Your page is now live at `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`. A sample-data copy is at the same address plus `/demo/`.

### 8. Point Supabase sign-in emails at your page

1. In Supabase open **Authentication**, then **URL Configuration**.
2. Set **Site URL** to your page address from step 7, then **Save**.

### 9. Create your login

1. Open your page and click **New here? Create an account**. Use your own email and a strong password. This login is only for your journal. It is **not** your broker login.
2. By default Supabase sends a confirmation email. Click the link in it, then sign in. (Supabase's built-in email service is limited to a few emails an hour. For a personal journal you can switch it off under **Authentication**, **Sign In / Providers**, **Email**, **Confirm email**.)
3. **Important:** once you are signed in, stop anyone else from creating accounts on your database. Go to **Authentication**, **Sign In / Providers** (older versions: **Settings**), and switch **Allow new users to sign up** **off**.

### 10. Connect your trading account

1. In Match-Trader open **API Access** and click **Generate API token**.
2. Fill in the form:
   - **Token name:** `Orbit`.
   - **Used via MCP:** leave it unticked.
   - **Trading account:** choose the account. One token works for one account only, so repeat these steps for each account.
   - **Expiry:** pick the longest (1 year).
3. On the next step choose **Read-only**. Orbit only needs `/account`, `/account-summary` and `/closed-positions`, and read-only cannot place or close trades. To place real orders from the terminal, choose **Full**, or **Custom** with the positions and pending orders rights, and reconnect the account with that token.
4. Click **Generate Token** and copy it right away. **It is shown only once.**
5. In Orbit open **Settings**, **Connect an account**, paste the token, add a name, the challenge name and the phase if you want, and click **Connect and import trades**.
6. Your history is imported. Pick the account in the menu to see it.

You can now close the Match-Trader page. Never paste a token into chat, email or an issue.

## Using Orbit

- **Live sync:** while Orbit is open on an account, a bar at the top shows when the next check runs. **Sync now** forces one. Turn live sync off under Settings.
- **Status and phase:** the Trader API does not include challenge phase or pass/fail data, so set **Status** and **Phase** per account in Settings. Use **Continues from** when connecting a Phase 2 account to link it to its Phase 1 account.
- **Challenge rules:** open **Challenge rules** under an account in Settings and enter the profit target, max daily loss and max total loss as a percent of the starting balance (for example 8, 5 and 10). These are estimates from your closed trades. Your firm may count open trades or reset at a different time, so its own dashboard is the official figure.
- **Journal:** write a plan before you trade and a review after. Add notes, tags and an emotion to any trade from its detail page.
- **Backup:** Settings, **Download backup (JSON)**. Backups never contain API tokens.
- **Remove an account:** Settings, **Remove**. This deletes the account, its trades and its stored token. To fully cut access also **revoke the token in Match-Trader's API Access page**.
- **Token expiry:** a bar appears when a token expires within 30 days or stops working. Create a new token and use **Reconnect with a new token** under that account.

## Update your copy later

1. On your fork click **Sync fork**, then **Update branch**. The page rebuilds itself.
2. If the release notes mention it, run the new `supabase/setup.sql` again (it is safe to repeat).
3. Paste the new `supabase/functions/mt-sync/index.ts` over the old one in **Edge Functions** and deploy, then check **Verify JWT** is still off.

## Run it on your own computer (optional)

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # production build in dist/
```

With no `.env` file it runs in **demo mode** on sample data. To use your own database, copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (step 4).

## Troubleshooting

| What you see | What to do |
| --- | --- |
| "Failed to fetch" when signing in or connecting | The page can't reach Supabase. Check the two GitHub variables (no extra spaces, URL starts with `https://`), re-run the **Deploy to GitHub Pages** workflow, and check your Supabase project is not paused. |
| Supabase project is "paused" | Free projects pause after about a week without use. Open the Supabase dashboard and click **Restore project**. Your data is kept. |
| "The mt-sync function is not deployed yet" | Step 5: the function name must be exactly `mt-sync`. |
| Connect fails with 401 or "Invalid JWT" | Step 5.5: switch **Verify JWT with legacy secret** off, save, and try again. |
| "Server setup incomplete: add the TOKEN_ENCRYPTION_KEY secret" | Step 6. After adding a secret, wait a few seconds, or redeploy the function. |
| "Token is invalid, expired or revoked" | Create a new read-only token in Match-Trader and use **Reconnect with a new token**. |
| "Token has no permission for this data" | Generate the token as **Read-only** (or tick Account, Account summary and Closed positions under Custom). |
| "Rate limited" | Match-Trader allows 20 history requests a minute per account. Wait a minute. Live sync stays well under this on its own. |
| Account connected but no trades | The account may have no closed trades yet. Press **Sync now**. New trades appear when positions close. |
| The page is blank, or the old version shows | Hard-refresh (Ctrl+Shift+R). Make sure the Pages source is **GitHub Actions** (step 7.3). |
| The workflow did not run | Step 7.4: enable workflows on your fork, then run **Deploy to GitHub Pages** manually. |
| No confirmation email | Check spam. Supabase's built-in email is rate limited, so wait or switch off **Confirm email** (step 9.2). |
| I forgot my journal password | On the sign-in page, use the reset option, or reset the user under **Authentication**, **Users** in Supabase. |

## Security notes

- Each API token is **read-only** and encrypted (AES-256-GCM) before it is stored. The key lives only in a function secret, and the token table has no access policies, so the browser can't read it.
- The web page only ever contains your Project URL and the **publishable** key. Row-level security makes every row private to your login.
- Turn off **Allow new users to sign up** after you create your login (step 9.3).
- Revoke a token in Match-Trader's **API Access** page whenever you stop using it.
- Orbit never asks for your broker password.
- The terminal can place real orders, only if you connect a token with trading rights, switch **Real orders** on and confirm each one. With such a token stored, anyone who can sign in to your Orbit account can trade that account, so use a strong password.

## Known limitations

- Works with accounts on **Match-Trader**. Other platforms (MT4, MT5, cTrader) are not supported.
- The API has no challenge phase or pass/fail data, so those fields are set by hand.
- Live sync and updates run only while Orbit is open. When you open it again it catches up from the last sync.
- Rule figures are estimates from closed trades, not the firm's official numbers.

## Disclaimer

Orbit is independent, open-source software. It is **not affiliated with or endorsed by Match-Trader or any broker or prop firm**, and nothing in it is financial advice.
Trading carries risk. You are responsible for checking that your broker or firm allows API access, for keeping your tokens safe, and for the accuracy of your own records.

## License

[MIT](LICENSE)
