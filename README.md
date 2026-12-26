# Krikbuzz Live
Env: DATABASE_URL, JWT_SECRET, GROQ_API_KEY, ADMIN_EMAIL, ADMIN_PASSWORD (GROQ_MODEL optional).
Run: `npm install && npm start`. Test: `npm test`.

Design: one Node process serves the API, WebSocket hub and web page. Balls are saved before broadcast.
Reconnect: live messages queue while missed balls replay, and duplicates are dropped by seq.
AI: commentary gets only that ball's facts; Ask uses the LLM to classify and SQL for numbers.
At scale: single process fan-out breaks first; add Redis pub/sub, one simulator leader, cached reads.
