# TalkSpace

Open lobby of rooms. Join any room to **talk (voice) and chat (text)** with strangers. The host can kick people (banned from that room) and appoint mods who can also kick.

Stack: Vite + React (static site on Vercel) · Supabase (anonymous auth, Postgres, Realtime). Voice is WebRTC with Supabase Realtime as signaling, so there is no extra server or paid voice service.

## Deploy in 4 steps

1. **Supabase**: create a project at supabase.com.
   - Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**.
   - SQL Editor → paste all of `supabase/schema.sql` → Run.
   - Project Settings → API: copy the **Project URL** and the **anon / publishable key**.
2. **GitHub**: push this folder to a repo.
3. **Vercel**: Add New Project → import the repo (Vite is auto-detected) → add env vars
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` → Deploy.
4. Open the URL on two devices and test. Voice needs HTTPS (Vercel provides it).

Local run: `cp .env.example .env`, fill it in, `npm install && npm run dev`.

## Limits to know
- Voice is a peer-to-peer mesh, capped at 6 people per room (chat has no cap). For bigger rooms, swap `src/voice.js` for LiveKit.
- Uses public STUN only. On a few strict networks (some corporate or mobile carriers) voice may not connect; adding a TURN server (e.g. Metered, Twilio) to `ICE` in `voice.js` fixes this.
- Anonymous accounts: a kicked person can clear their browser data and rejoin as a new user. Email or Google login would make bans stick.
