# Orbit sync (browser extension)

Reads the trade history your trading platform page already loads and copies it into your own Orbit (Supabase) journal.

## Install (Chrome / Brave)
1. Open `brave://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
2. **Load unpacked** and choose this `extension` folder.
3. Log in to your platform in a tab and open **My accounts** once.
4. Click the extension icon, connect with your Supabase project URL, public (anon/publishable) key, and your Orbit email and password.
5. Pick an account (or All accounts) and press **Fetch & sync**.

## Notes
- It only reads. It never places trades and never sees your broker password.
- Your Orbit password is used once to sign in and is not stored; the extension keeps a session token in its own local storage.
- The match patterns in `manifest.json` (`*.aquafunded.com`, `*.match-trader.com`) decide which sites it runs on. Edit them for another platform.
- Check your prop firm's rules before using automated history fetching.
