WRONG ANSWERS ONLY — VERSION 6

UPDATE YOUR EXISTING NETLIFY SITE
1. Extract this ZIP to a new folder. The folder must contain index.html, sw.js, the manifest and icons.
2. Log in to your existing Netlify project and open Deploys.
3. Drag the extracted folder into the manual deployment area. Do not create a new project.
4. When the deploy is ready, open your usual game address. Refresh the page on every device. If an installed home-screen app still shows an old version, close and reopen it or try a private/incognito browser window.
5. Check that the footer says V6. Create a fresh room; do not reuse an old V5 room. The Firebase web configuration from your supplied V5 file is preserved, so you should not need to set up Firebase again if V5 was working.

HOW TO PLAY
- One player creates a room and shares the 5-character code. Everyone else joins.
- The host selects the game length and category. Every answer round lasts 40 seconds. The EASY / MEDIUM / HARD labels help players decide whether to solve the phrase or go creative.
- Regular rounds show first letters generated from the stored answer. Submit one real or funny wrong answer.
- Special rounds say WRONG ANSWERS ONLY and show a funny scenario plus 3–6 unrestricted initials. Invent a response to the scenario; aim for one word per letter. There is no correct answer. Five- and seven-round games contain 2 special rounds; ten- and fifteen-round games contain 4.
- Vote for your favorite eligible wrong answer in 15 seconds. No self-voting and no skip button. If time expires without a vote, no vote is recorded. If there are no eligible alternatives for you, wait for the reveal. Empty submissions do not appear in voting.
- Correct answer: 100 points. Creative votes: 100 for first, 50 for second, 25 for third. Only entries with votes earn creative points. Tied entries share placement and points (e.g., two tied for first each get 100; the next entry gets third-place points).
- End-of-game bonuses: most total votes +100; most correct regular answers +75. Ties receive the full bonus; no bonus for a metric when its maximum is zero.
- After the last recap, the host starts the finale. Each bonus is revealed, then players are revealed from last place to first. A joint winner is shown if scores are tied. The champion splash leads to the final leaderboard. The host can advance the synchronized presentation; any player can view the leaderboard immediately. The host can rematch from the final leaderboard.
- The rules sheet on the join page explains the game. Custom regular phrases derive their initials automatically.

TEST CHECKLIST
- Try a new 5-round Everything mixed room with at least 3 separate devices or browser profiles (use incognito when another player needs a separate Firebase identity).
- Verify the game shows exactly two creative rounds, 40 seconds for each round, and 15 seconds for voting.
- Try a correct guess, creative answer, voting, and allowing a vote to expire.
- Compare totals at the recap and awards/leaderboard. Try a rematch.
- Category-specific games require enough regular phrases in the selected category. If a category is too small, choose fewer rounds, Everything mixed, or add custom phrases.

NOTES
- Existing Firebase config is unchanged; do not replace it with placeholder values. If you ever move to a new Firebase project, use its web config including the exact Realtime Database URL and enable Anonymous Authentication. Your Firebase console may also need the Netlify domain authorized.
- This is a casual prototype, not a secure public/commercial game. Firebase database rules must restrict access appropriately and public launch needs trusted back-end validation of answers, votes and scores. If you are still using the old permissive prototype rules, authenticated users could read or alter room data. No production security-rule changes were made in V6.
- The host browser advances timed gameplay. Keep the host connected and the game tab open. Host migration/rejoining mid-match is not implemented. Internet access is required.
- The phrase bank is client-readable. Existing phrase wording and categories were retained from V5; new scenarios are original prompts. Difficulty labels are estimates based on phrase length and word count, not play-tested ratings. No exact creative initials enforcement: players vote on creativity.
- All players should refresh to V6 before creating or joining a new room.
