# HOMIE — setup guide

This is a real, working website: accounts, live group chat, real voice/video calls,
screen sharing, and synced music — all on free services. Follow these steps once
and it's live.

## Part 1 — Create your free backend (Firebase)

1. Go to https://console.firebase.google.com and sign in with any Google account.
2. Click **Add project**, name it "homie" (or anything), finish the wizard (you can
   turn off Google Analytics — not needed).
3. On the project home page, click the **</>** (web) icon to add a web app.
   Give it a nickname like "homie-web" and click **Register app**.
4. Firebase shows you a code block with a `firebaseConfig` object — six lines
   like `apiKey: "..."`, `authDomain: "..."`, etc.
5. Open `firebase-init.js` in this folder and replace the placeholder values
   with the real ones Firebase gave you. Save the file.
6. In the left sidebar, go to **Build > Authentication** → click **Get started**
   → under "Sign-in method", enable **Email/Password**.
7. In the left sidebar, go to **Build > Firestore Database** → click
   **Create database** → choose **Start in test mode** → pick any region → Enable.

   Note: test mode allows open read/write for 30 days, which is fine while you're
   building. Before sharing this widely long-term, tighten the rules under
   Firestore → Rules (I can help write proper rules once you're ready).

That's it for the backend — no server to run, Firebase hosts the database and
handles logins for free.

## Part 2 — Put the website online

The easiest free option with no coding tools needed:

1. Go to https://app.netlify.com/drop in your browser.
2. Drag this entire `homie-website` folder onto the page.
3. Netlify gives you a live link like `https://random-name-123.netlify.app`
   in a few seconds. That's your real, working HOMIE website.
4. Send that link to your friends. Each person creates an account (name, email,
   password) and lands in the shared group chat.

## Part 3 — Turn on file sharing (optional)

File sharing uses **Cloudinary** instead of Firebase Storage — Firebase Storage
now requires linking a credit card even for free usage, so Cloudinary keeps
this completely free with no card needed.

1. Go to https://cloudinary.com/users/register/free and sign up (free account,
   no card required).
2. On your Cloudinary dashboard, copy your **Cloud name** (shown near the top
   of the page).
3. Click the gear icon (Settings) → **Upload** tab → scroll to
   "Upload presets" → **Add upload preset**.
4. Set **Signing Mode** to **Unsigned**, give the preset any name you like,
   and click **Save**.
5. Open `cloudinary-config.js` in this folder and paste in your cloud name
   and preset name.
6. Re-deploy (drag the folder onto Netlify again). The 📎 button in chat now
   uploads real files and images that everyone in the chat can open.

Cloudinary's free tier includes 25 GB of storage and 25 GB of bandwidth a
month — more than enough for a friend group sharing clips and images.

## What works right now

- Real accounts (sign up / log in), stored securely by Firebase
- Real-time group chat, synced instantly across everyone
- An online/offline indicator for each friend
- Real voice and video calls between whoever's online (peer-to-peer, no
  server cost) — works well for small groups (roughly up to 4–5 people at once)
- Real screen sharing during a call (desktop Chrome, Edge, or Firefox — screen
  sharing isn't supported on most mobile browsers)
- A shared music player — paste any YouTube link and everyone in the call
  hears it together, synced automatically
- File and image sharing in chat (once Cloudinary is set up in Part 3) —
  paste an image and it shows as a preview, other files show as a tappable
  download chip

## Known limits of this version (worth knowing)

- It's one shared group room for now, not multiple servers/channels — matches
  what you asked for, but say the word if you want separate rooms later
- Calls use a "mesh" connection (everyone connects directly to everyone else),
  which is free but gets heavier past ~5 people; a bigger group would need a
  paid video service like LiveKit or Agora
- Firestore's free tier comfortably covers a friend group's chat and call
  signaling; it only costs money if usage gets very high

## If something doesn't work

- Camera/mic/screen-share prompts only work over HTTPS — Netlify links are
  HTTPS by default, so you're covered
- If login fails, double check the six values in `firebase-init.js` match
  Firebase exactly
- If chat loads but calls don't connect, make sure Firestore is in test mode
  (or that your security rules allow reads/writes to `callRoom`)
