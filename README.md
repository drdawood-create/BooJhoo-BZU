# BooJho BZU

Live quiz competitions for classrooms and departments (Department of Environmental Sciences, BZU Multan). Static site on GitHub Pages: no server, no accounts. Host shows questions, players join from phones with a PIN.

Live: https://drdawood-create.github.io/BooJhoo-BZU/

## Features
- Admin-passcode gate for hosting (players need no passcode)
- Multiple rounds; each round has its own source, level, question count, time limit and points multiplier (x1/x2/x3)
- Built-in question banks by course, including Ozone and the Montreal Protocol (review them for accuracy before use), random draw without repeats, shuffled answer options
- Custom questions: paste, or import .txt / .csv / .xlsx
- Individual or team mode, live leaderboards, CSV export of results
- Caps: up to 8 rounds, 100 questions per game

## Question format
Question text
A) option
B) option
C) option
D) option
Answer: B
Topic: Climate Change      (optional)
Level: Easy                (optional: Easy, Medium, Hard)
Blank line between questions. CSV/Excel columns: Question,A,B,C,D,Answer,Topic,Level (a template can be downloaded in the host page).

## Admin passcode
Stored only as a PBKDF2 hash in config.js. To change it: in the host page open "Change admin passcode", enter a new passcode, copy the generated line, replace the content of config.js on GitHub and commit.
Note: this is a practical gate on a static site, not real server-side security; someone who edits their own copy of the files can bypass it.

## How it works
Messages travel through free public MQTT relays over WebSocket (3 at once, duplicates dropped). The host's browser acts as the game server, so keep the host tab open.

MIT licensed.
