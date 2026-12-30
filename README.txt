# Wrong Answers Only — Version 2

## What is included
- `index.html` — the game
- `manifest.webmanifest`, `sw.js`, and app icons — installable PWA support
- Firebase Realtime Database + anonymous sign-in multiplayer
- 30-second answer timer, 15-second voting timer, one vote per player, no self-votes
- 5/7/10/15 round choices, categories, custom host phrases, double-points round, live score recap, final leaderboard, end-game awards, rematch, sound effects and confetti

## Before you start
You need a free Google account and a Firebase project. This is a casual prototype for friends/family, not a cheat-proof commercial game. Do not put private information in room names or answers. Firebase client configuration is public by design; database security rules and Authentication are essential.

## Step 1 — Create the Firebase project
1. Go to https://console.firebase.google.com/ and sign in.
2. Click **Add project**. Name it `wrong-answers-only` (or any name). You can turn Google Analytics off for this test.
3. When the project is ready, click the **Web** icon (`</>`) to add a web app. Give it a nickname such as `Wrong Answers Only`. You do not need Firebase Hosting here.
4. Firebase displays a `firebaseConfig` object. Keep this page open or copy the values somewhere temporarily.

## Step 2 — Turn on Anonymous Authentication
1. In Firebase, open **Build → Authentication**.
2. Click **Get started**.
3. Open **Sign-in method** (or **Sign-in providers**).
4. Select **Anonymous**, enable it, and save.

## Step 3 — Create the Realtime Database
1. Open **Build → Realtime Database**.
2. Click **Create Database**.
3. Choose a location close to your players (for example, a US region).
4. Choose **Start in locked mode**.
5. After it is created, copy the database URL shown at the top. It looks like `https://YOUR-PROJECT-default-rtdb.firebaseio.com` or uses a regional `firebasedatabase.app` domain.

## Step 4 — Add basic database rules
1. In Realtime Database, open the **Rules** tab.
2. Replace the rules with the following and click **Publish**:

```json
{
  "rules": {
    ".read": "auth != null",
    ".write": "auth != null"
  }
}
```

Important: these are simple prototype rules so signed-in players can play. They do NOT prevent a determined player from tampering with game data or scores. Do not use this rule set for a public/commercial launch. A production game should use server-side Cloud Functions or another trusted backend to validate host actions, submissions, voting, and scoring, plus per-room membership rules and rate limits.

## Step 5 — Put your Firebase config into the game
1. Open `index.html` in a plain text editor (Notepad on Windows, TextEdit in plain-text mode, or VS Code).
2. Find the block near the top of the script that starts `const firebaseConfig = {`.
3. Replace the four `PASTE_...` values with your actual `apiKey`, `authDomain`, `databaseURL`, `projectId`, and `appId` values from your Firebase web app and Realtime Database.
4. Save the file. Do not add quotation marks around the whole object; keep the existing format.

Example shape (your values will be different):
```js
const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "my-project.firebaseapp.com",
  databaseURL: "https://my-project-default-rtdb.firebaseio.com",
  projectId: "my-project",
  appId: "1:123456:web:abcdef"
};
```

## Step 6 — Put the game online (easiest beginner route: Netlify Drop)
1. Unzip this download on your computer.
2. Open https://app.netlify.com/drop in your browser.
3. Sign up or sign in to Netlify.
4. Drag the **whole `wrong_answers_only_v2` folder** onto the Netlify Drop area. Do not drag only `index.html`; the manifest, service worker and icons must go too.
5. Netlify gives you a web address ending in `netlify.app`. Open it on your phone and computer.
6. Share that link with friends. One person taps **Create a room**, shares the five-character code, and everyone else enters their name and code and taps **Join room**.

The site must be served over HTTPS for anonymous auth and service workers. Netlify provides HTTPS automatically. If you edit the game later, drag the updated folder to your Netlify site again to redeploy.

## Step 7 — Test it with two devices
1. Open the game on your phone and create a room.
2. Open the same web address on another phone, tablet, or computer (a private/incognito tab is useful) and join with the code.
3. Start the game. Test submitting a correct answer, a wrong answer, skipping a vote, waiting for the timer, and playing a rematch.
4. If you see **Setup needed**, the Firebase config was not replaced correctly.
5. If you see a Firebase permission error, check that Anonymous sign-in is enabled and the Realtime Database rules were published.

## How to play
- Host creates a room and chooses rounds and a category.
- Players have 30 seconds to solve the initials.
- If there are at least two wrong answers, players get 15 seconds to vote for the funniest wrong answer. You cannot vote for your own.
- Correct answers earn 100 points; fastest and second-fastest correct answers earn speed bonuses.
- The funniest answers earn 50/25/10 points.
- One randomly selected round is double points.
- Host advances rounds; final leaderboard and confetti appear at the end.

## Notes / current limitations
- This is a first playable version, not a commercial-grade backend. The room host's browser advances timed phases; if the host disconnects at a critical moment, the game may pause until they reconnect. Rejoin as host is not yet automatic. Rounds advance immediately when everyone has submitted/voted, or automatically when the timer expires.
- The game uses a shared client-readable phrase bank. This is fine for a casual party game but not for competitive anti-cheat play.
- Custom phrases are currently held by the host's browser for that session and are not persisted after refresh.
- Sound uses browser audio and may begin only after the player interacts with the page.
- PWA offline caching stores the shell, but multiplayer still requires an internet connection.
