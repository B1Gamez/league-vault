# League Vault

A desktop- and mobile-friendly history site for a Sleeper fantasy football league. It is a static web app: plain HTML, CSS and JavaScript, with no build step and no backend. It reads Sleeper's public API directly from the browser and follows `previous_league_id` to pull in every past season automatically.

## Features

| Page | What's on it |
|---|---|
| **Home** | **During the playoffs:** the live playoff bracket and the 🚽 toilet bowl at the top. **After the championship:** a spotlight on the champion (path to the title, season MVP, titles) and on the last-place finisher (roast lines from their stats, plus the punishment). Preview either one for a past season with `#/?preview=2025` or `#/?preview=2025&stage=playoffs`. Otherwise: Reigning champ, the current leader, season high score and all-time leaders. A **record book** shows what happened last week. This week's matchups have live scores, the all-time series record, and **storyline tags**: rivalry, title-game or playoff rematch, division game, top-3 showdown, playoff bubble battle, revenge game. |
| **Weekly** | For any week of any season: a **written recap** of the week (copy it to the group chat, or tap **Share image** for a ready-to-post recap graphic); **power rankings** with movement arrows; **awards** (top and low score, unluckiest loss, luckiest win, blowout, nail-biter, player of the week, bench blunder, best benched player, perfect lineups); **lineup grades** (best possible score vs. actual, points left on the bench); season-long lineup efficiency; and the week's record-book alerts. |
| **Standings** | Any season, with a **standings race** chart and a **weekly scores** chart: record, PF/PA, PPG, **all-play record**, **luck** (actual wins minus expected wins), streak, divisions and playoff finish. Every column sorts. |
| **Playoffs** | A **playoff odds by week** chart, plus **playoff odds** from 10,000 Monte Carlo sims: % to make the playoffs, earn a bye, get the #1 seed, reach the final, win the title, or finish last; average seed; and what this week's win or loss does to your odds. Also a seed-probability heatmap, an "if the season ended today" bracket, and the real **bracket** (with scores and the consolation bracket) for any season. |
| **Head-to-Head** | All-time W-L matrix for every manager against every other, filterable to regular season or playoffs. Leaderboards for the most-played and most lopsided rivalries. Click any cell for the full series: game log, biggest wins and current streak. |
| **Records** | All-time standings (titles, playoff appearances and playoff record). Single-game records: highest and lowest scores, blowouts, closest games, shootouts, most points in a loss, fewest points in a win. Season records: most and fewest PF, best and worst records, luckiest and unluckiest seasons. Longest win and loss streaks. |
| **Matchup** | Tap any game (from Home, Weekly or a head-to-head log) to see both starting lineups slot by slot with each player's points, the benches, the best possible lineups, the pre-game win probability and storyline tags. |
| **Trades** | Every trade with a grade from A to F, based on the points each side actually started afterward. Traded draft picks count the player drafted with them. Also a trade ledger per manager, the best waiver and free-agent pickups, and waiver activity (pickups, FAAB spent, points started from pickups). |
| **Drafts** | Each draft's grades, biggest steals and busts (drafted RB8, finished RB2 = +6), a color-coded draft board, and all-time best drafters. |
| **History** | Trophy case, a list of managers still chasing a first title, and a card for each season with champion, runner-up, 3rd place, regular-season #1, points leader and last place. |
| **League** | The current punishment, a last-place watch (odds from the simulation), a Hall of Shame of every season's last-place finisher, and the league constitution. |
| **Managers** | A profile for each manager: career and playoff record, titles, PPG, nemesis and favorite victim, season-by-season results, every head-to-head series, and their best and worst games. |

## Run it locally

```powershell
python serve.py
```

Then open http://localhost:8080. On the setup screen, search by Sleeper username or paste your **current** season's league ID.

## Put it online for free (GitHub Pages)

1. Create a GitHub repository and push this folder to it.
2. In the repository, go to **Settings → Pages**, choose **Deploy from a branch**, pick `main` and `/ (root)`, then save.
3. After about a minute the site is live at `https://<you>.github.io/<repo>/`.
4. In the app, open **Settings → Share with your league** to copy a link that includes `?league=<id>`. Anyone who opens it goes straight to your league. On a phone, use **Add to Home Screen** to install it like an app.

Netlify, Cloudflare Pages and Vercel also work: drag and drop the folder, with no build command.

## Commissioner-editable content

These files live in the repository, so edit them on GitHub and the site updates on the next deploy:

- `content/league.json`: `leagueId` sets the league everyone sees when they open the site without a `?league=` link. It also holds this season's punishment and the `hallOfShame` entries (`season`, `punishment`, `status`: pending / in progress / completed, and an optional `proof` link).
- `content/constitution.md`: the league rules in Markdown. It's a template now, so fill in the blanks.

## How things are calculated

- **Owners, not rosters:** history follows the Sleeper user, so team-name changes and roster-slot changes don't break records. Co-owners are not tracked separately.
- **Game types:** a game is *regular* before `playoff_week_start`, *playoff* when it matches a winners-bracket game, and *consolation* otherwise. Consolation games and 3rd/5th-place games count toward no records.
- **Standings and seeding:** ranked by wins (including median games and ½ for ties), then points for. When the league has divisions, the division winners take the top seeds. Records match Sleeper's own standings, with one exception: a game whose result changed after a later stat correction uses the corrected score.
- **Playoff odds:** each team's weekly score is drawn from a normal distribution built from its scoring this season. The mean and spread are regressed toward the league average, weighted as 4 games. The rest of Sleeper's schedule is played out, the league's tiebreakers are applied, and then the fixed bracket is simulated. Before the regular season ends, the bracket Sleeper publishes is provisional, so the app shows odds instead.
- **Clinched / eliminated:** these badges are mathematically certain, not taken from the simulation. A team has clinched when it makes the playoffs in every possible outcome of the remaining games, even losing every points-for tiebreaker. A team is eliminated when it misses in every outcome, even winning every tiebreaker. With 16 or fewer games left, every outcome is checked. Earlier in the season the app uses a looser bound that can show a clinch later than it really happens, but never wrongly. A tie in points within a single game isn't counted as an outcome.
- **Last place:** the team that loses the toilet bowl final (Sleeper's losers bracket, where the lower score advances). In a season where everyone made the playoffs, it's the loser of the lowest placement game. With no brackets at all, it's the worst regular-season record. Last-place odds simulate the toilet bowl.
- **Divisions:** the standings show a table for each division, with division record and games back. Division leaders take the top seeds, and the playoff odds include each team's chance to win its division.
- **Trade grades:** for each side, the points its incoming players scored *in that team's starting lineup* after the trade. Redraft leagues count through the end of that season; keeper and dynasty leagues count through today. A trade gets no grade until 3 weeks have been played after it.
- **Draft value:** compares where a player was drafted among his position with where he finished among drafted players at that position (regular-season league scoring). The draft grade ranks teams by the total points their picks scored.
- **Bench points:** the best lineup that could have been started from the team's own roster that week, respecting its lineup slots (flex and superflex included), minus what it actually scored.
- **Power rankings:** 50% season all-play win %, 30% all-play win % over the last 3 weeks, 20% actual win %.
- **Playoff bracket:** Sleeper puts placement games inside the winners bracket, so the app traces the real path to the championship. Only those games count as playoff games.
- **New seasons:** Sleeper gives a league a new ID every year. The app follows the chain back for history, and forward too: when a new season opens, it looks at a few managers' leagues for one that renewed from yours and switches to it. During the offseason, pages keep showing the last season that was played until the new one starts.
- **Caching:** completed seasons are stored permanently in the browser's localStorage. Current-season data refreshes every 5 minutes, or right away with the ↻ button.

## Files

```
index.html            app shell + navigation
css/styles.css        all styling (light + dark mode, responsive)
js/api.js             Sleeper API client + cache
js/league.js          loads the league history chain, normalizes it into a model
js/stats.js           standings, all-play, H2H, records, streaks
js/sim.js             Monte Carlo playoff odds
js/bracket.js         bracket builder + renderer
js/extras.js          on-demand data: player names, transactions, drafts
js/weekly.js          optimal lineups, weekly awards, power rankings
js/alerts.js          record-book alerts + matchup storyline tags
js/tradeAnalysis.js   trade grades + waiver pickup value
js/draftAnalysis.js   draft value + grades
js/clinch.js          clinched / eliminated calculation
js/charts.js          SVG line charts (all teams in gray, up to 4 highlighted)
js/recap.js           written weekly recap
js/shareCard.js       shareable recap image (canvas)
js/content.js         loads content/ files, tiny Markdown renderer
content/              commissioner-editable league content
js/views/*.js         one file per page
sw.js, manifest.webmanifest, icon.svg   installable PWA bits
serve.py              local dev server (no caching)
```
