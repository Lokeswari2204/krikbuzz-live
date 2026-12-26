# Architecture

## Diagram
```mermaid
flowchart LR
  C[Web client] -- REST --> A[Express API]
  C <-- WebSocket --> H[WebSocket hub]
  S[Ball simulator] --> DB[(Postgres)]
  S --> H
  A --> DB
  H -- replay --> DB
  S -. commentary .-> L[Groq LLM]
  A -. classify, moderate .-> L
```
All server parts run in one Node process.

## Data model
- users(id, email unique, name, hash, role)
- balls(match_id, seq, loop, innings, over, ball, batter, bowler, runs, extra, wicket, legal, commentary); primary key (match_id, seq)
- predictions(match_id, loop, innings, over, user_id, bucket, points); primary key makes one prediction per fan per over
- chats(id, match_id, name, text, at)

## Key flows
- Reconnect: the client sends its last seq. New balls are queued while missed ones are read from Postgres, then duplicates are skipped by seq.
- Ask: the LLM picks a question type; SQL supplies every number. Other questions are refused.
- Commentary: sent after the ball, so the feed never waits. A template line is used if the LLM fails.

## Trade-offs and limits
- One process is simple, but two instances would clash. Scaling needs Redis pub/sub and a single simulator leader.
- The chat rate limit is held in memory and resets on restart.
- If the LLM is down, moderation falls back to a small word list.
- The LLM commentary is restricted by prompt and input, which does not guarantee it is error free.
- A restart begins a new match loop, so seq keeps increasing.
