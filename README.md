# AI Shark Tank

Pitch a startup out loud to five AI investors. They interrupt, check your maths while you are still talking, then make offers or swim off.

**Live:** https://chum-upq2.onrender.com (free hosting, so the first visit can take a minute to wake up)

![The tank during questions](docs/tank.png)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Stuti1510/AI-Shark-Tank)

## Run it

Needs Node 22.5 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 33 tests, including whole simulated pitches
npm run build && npm start
```

It works with no API keys: written lines, the browser's speech recognition and the operating system's voices. Copy `.env.example` to `.env` to upgrade either half.

| Set | You get |
| --- | --- |
| nothing | Written lines, browser voices |
| `LLM_API_KEY` | A language model writes every line (Groq by default, any OpenAI-style endpoint) |
| `DEEPGRAM_API_KEY` | Streaming transcription and five distinct streamed voices |

Speech recognition without Deepgram needs Chrome, Edge or Safari. Every browser can type.

## The pages

| Address | What it is |
| --- | --- |
| `/` | Throw the investors one line and get bitten |
| `/investors`, `/investors/margo` | Who they are, what they ask, how to win them over |
| `/check` | Paste a pitch and see what they will write down and attack |
| `/how` | The turn-taking engine running live, which you can interrupt |
| `/pitch` | The tank |
| `/log` | Your past pitches, kept in your browser |
| `/r/:id` | A result shared by link |

## The hard parts

### Six people, one microphone

Asking a model "who should speak next?" costs a round trip on every turn. Here each investor makes a **bid** between 0 and 1, computed by plain arithmetic from what they care about, what was just said and how long they have waited ([`floor.ts`](src/engine/floor.ts)). Bids are cheap enough to recompute on every partial transcript, so an investor can cut in *while you are still speaking*. The bar is high while you talk and low when you stop. There is one floor, held by one [`Room`](src/engine/room.ts), so two investors can never speak at once, and a test checks that.

### Being interrupted, in both directions

- **They cut you off.** The first words ("Stop." "Whoa, whoa, whoa!") are pre-written and sent instantly, while the model writes the rest.
- **You talk over them.** Generation and audio are cancelled. The browser continuously reports how many characters have been *heard*, and the shared history is trimmed to the last whole word that reached your ears. Without that, agents refer to sentences nobody heard.
- **Their voice comes back through your microphone.** Text that mostly matches what is playing is treated as an echo. "Mm-hm" and "okay" do not count as interruptions either.

### Latency

| Trick | Where |
| --- | --- |
| **Speculative replies.** 220 ms into a pause, the likeliest investor starts writing. Carry on talking and the draft is aborted. | `Room.speculate` |
| **Endpointing by meaning.** "We sell to clinics and…" earns a longer wait than "We sell to clinics." | `endpointDelay` |
| **Clause-sized audio.** The first short clause is synthesised alone, and later clauses are made while it plays. | `clauses`, `Mouth` |
| **A deadline.** If the model has not spoken in 1.4 s, a written line takes over. | `Room.pump` |

The Backstage tab in the tank shows the measured delay and the head start for each reply.

### The model never does the maths

Claims are parsed into a [`Ledger`](src/engine/ledger.ts) that understands "$50k", "fifty thousand" and "₹50 lakh". It computes valuation, margins and ratios, and notices when a figure changes. Investors get a finished fact to be rude about. Interest and offers are computed too, so you cannot talk the model into a better deal by telling it to ignore its instructions.

## How it fits together

```
browser                                    server
  microphone ── text or 16 kHz audio ──▶  transcription (Deepgram)
                                               │ partial + final text
  caption, animation ◀── events ───────  Room ─┤ bids, ledger, offers
                                               │ one line at a time
  loudspeaker ◀── 24 kHz audio ────────  voices ◀─ clauses ◀─ model
       └── "heard 41 characters" ──────▶  Room
```

`src/engine` has no dependencies and no timers of its own: the host calls `tick()`. That lets tests run a five-minute pitch in milliseconds, and lets the same `Room` run inside the browser tab when no server is available.

| Folder | What is in it |
| --- | --- |
| `src/engine` | Turn-taking, number checks, offers, the written lines |
| `src/server` | WebSocket host, model and voice streaming, shared results in SQLite |
| `src/client` | The pages, the tank, five SVG investors |

## Limits worth knowing

- This is a student project with invented characters. It is not connected with the Shark Tank television show.
- Language support is English only.
- On Render's free plan the server sleeps when idle, takes about a minute to wake, and loses shared result links when it restarts. A persistent disk and `DB_PATH` fix the last part.
- AI Shark Tank does not store recordings, though speech recognition sends audio to your browser maker or to Deepgram. A finished result is saved without its transcript so that its link works.
