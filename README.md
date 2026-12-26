# Krikbuzz Live
A real-time cricket match centre with AI.

Live: https://krikbuzz-live-yu6g.onrender.com/

## Setup
Needs Node 20+ and Postgres. Copy the names in `.env.example` into your environment variables (the app does not load a .env file).
`npm install`, then `npm start`. Tests: `npm test`.

## Test logins
Fan: fan@example.com / Fan@12345
Admin credentials are not published in this repo. New fans can sign up on the site.

## Feature status
| Item | Status |
|---|---|
| M1 Auth and roles | Built |
| M2 Live feed, M3 Realtime replay | Built; reconnect checked by hand |
| M4 Predictions, M5 Chat, M6 AI, M7 UI | Built |
| 50-client latency | Not load tested |
| G1 Redis, G2 Innings summary, Bonus | Not built |
| Tests | Prediction scoring only; no API contract tests |

## AI usage log
- Claude (Anthropic): generated the application code, these documents, a fix for a duplicate ball sequence error, and setup and deployment guidance.
- Groq (openai/gpt-oss-20b by default): runs inside the app for commentary, question classification and chat moderation.
