# BooJho BZU

Free live quiz competitions for classrooms and departments, Kahoot-style. One person hosts on a laptop or projector, everyone else joins from their phone with a 6-digit PIN. No accounts, no server of your own, no database: this is a static site you can host on GitHub Pages.

Built for the Department of Environmental Sciences, Bahauddin Zakariya University, Multan.

## Features

- Host screen with Game PIN and join link, live lobby, countdown bar, answer counts and leaderboard after every question
- Four coloured answer buttons on phones; faster correct answers earn more (up to 1000 points)
- Individual mode or team mode (team score is the average of its members, so bigger teams get no advantage)
- Question sets: four course presets, your own sets saved in the browser, import and download as .txt
- Results export to CSV (rank, nickname, team, score, number correct, and Q1..Qn right/wrong) for grading
- Players who lose connection or reload the page can rejoin with the same nickname and keep their score

## Publish it on GitHub Pages

1. Create a new public repository on GitHub.
2. Upload all files in this folder (including the hidden .nojekyll file) to the main branch.
3. Open Settings, then Pages, choose Deploy from a branch, select main and / (root), then save.
4. After a minute your site is live at https://YOUR-USERNAME.github.io/REPOSITORY-NAME/

## How to run a competition

1. Open the site, choose Host a competition, pick a question set (or paste your own) and press Create game.
2. Show the PIN on the projector. Students open the site on their phones and enter the PIN and a nickname. Ask them to use their roll number if you need to grade them.
3. Press Start quiz. After the last question, press Export results (CSV).

Keep the host tab open and in the foreground for the whole game. If the host closes it, the game ends.

## Question format

```
Which gas contributes most to human-caused warming?
A) Carbon dioxide
B) Nitrogen
C) Argon
D) Oxygen
Answer: A
```

Leave a blank line between questions. Each question needs 2 to 4 options.

## How it works, and limits

- The host and the players exchange small messages through free public MQTT relay servers over WebSocket (HiveMQ, EMQX and the Mosquitto test server). All three are used at once and duplicate messages are dropped, so the game keeps working if one relay is blocked or down. There is no peer-to-peer connection, so Wi-Fi client isolation is not a problem.
- The relays only need normal outbound WebSocket access on ports 8884, 8084 and 8081. A very strict network may block them; if students cannot join, ask them to switch to mobile data.
- The relays are public and unauthenticated. Anyone who knows or guesses a PIN could listen in or join, so do not put confidential material in a quiz.
- Expect comfortable play with a normal class. Public relays have rate limits, so test with your real class size before a graded event.
- Saved question sets live in the browser that saved them. Use Download .txt to back them up.
- Scores are not stored anywhere after the game, so export the CSV before pressing New game.
- A determined player can tamper with their own timing, so use this for engagement and practice rather than high-stakes marks.

## Files

| File | Purpose |
| --- | --- |
| index.html | Page shell |
| style.css | Styling and the BooJho logo style |
| questions.js | Built-in question sets (check them against your course content) |
| app.js | Host and player logic and the relay layer |

## Licence

MIT, see LICENSE.
