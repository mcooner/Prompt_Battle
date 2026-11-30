# Prompt Battle Arena

A friendly, arcade-style competition for live AI training sessions. Two participants (or teams) get the **same workplace challenge**, write their own prompts, and the app scores both against one rubric, plays an animated fight, and reveals the winner with practical feedback and a suggested rewrite of each prompt.

Original characters, art and sound effects only (no external assets, nothing from any existing game).

## Quick start (Windows, macOS, Linux)

Requires **Node.js 18 or newer** ([nodejs.org](https://nodejs.org)). There are **no npm dependencies** to install.

```powershell
git clone https://github.com/mcooner/Prompt_Battle.git
cd Prompt_Battle
npm start
```

Open <http://localhost:3000> and share your screen. With no configuration the app runs in **Demonstration Mode**.

### Enable live AI evaluation

```powershell
copy .env.example .env      # macOS/Linux: cp .env.example .env
notepad .env                # set AI_PROVIDER and AI_API_KEY
npm start
```

| Variable | Required | Meaning |
|---|---|---|
| `AI_PROVIDER` | yes | `openai` (any OpenAI-compatible Chat Completions API) or `anthropic` |
| `AI_API_KEY` | yes | Provider secret. Stays on the server; never sent to the browser |
| `AI_MODEL` | no | Defaults: `gpt-4o-mini` (openai), `claude-sonnet-5-5` (anthropic). Change if your account uses another model |
| `AI_BASE_URL` | no | For gateways or local servers, e.g. `http://localhost:11434/v1` (Ollama; use any non-empty key) |
| `AI_TIMEOUT_MS` | no | Default `60000` |
| `AI_MAX_TOKENS`, `AI_TEMPERATURE` | no | Left to provider defaults when blank |
| `PORT` | no | Default `3000` |

The startup message and the setup screen both say whether live evaluation is enabled and, if not, exactly what is missing. Real environment variables override `.env`. `.env` is git-ignored.

## Running a session

1. **Setup**: title, pick a sample challenge (or write one), describe the task, enter names, choose Live AI or Demonstration mode, optionally set a writing timer, optionally skip the animation.
2. **Prompts**: two large entry areas with names, fighters, character counts and READY badges. **Start Battle** stays disabled until the challenge and both prompts exist. **Hide prompts** masks them until you want to reveal them. The timer has Start/Pause/Reset.
3. **Battle**: countdown, fight, health bars. The fight keeps going (lightweight) while the evaluation finishes. **Skip animation** is always available.
4. **Results**: winner or tie, scores out of 100, side-by-side scorecards with a reason per category, what each prompt did well, the single most useful improvement, a suggested revised prompt, **Copy results as text**, **Rematch** (same challenge, prompts kept so people can revise; "Use in rematch" loads a suggested rewrite) and **New battle**.

**Reset for new group** (top right) clears everything including names.

The "Sound" toggle (muted by default; synthesized in the browser) and "Reduce motion" toggle are in the top bar. The OS reduced-motion preference is respected automatically; in that mode, and when animation is skipped, the app shows static fighters with a text status and goes straight to the results. All controls are keyboard-accessible, and outcomes use text labels (WINNER / RUNNER-UP / TIE, READY / WAITING) in addition to color.

## Scoring

Both prompts are judged against the same 100-point rubric:

| Category | Points |
|---|---|
| Task clarity | 20 |
| Relevant context | 20 |
| Desired output | 15 |
| Constraints and boundaries | 15 |
| Audience and purpose | 15 |
| Practical completeness | 15 |

- The evaluator returns category scores with reasons, strengths, an improvement, a revised prompt and a rationale. **The application validates every score range and calculates totals and the winner itself**; any totals or winner a model returns are ignored. Equal totals are a tie.
- Out-of-range scores, missing fields or malformed JSON are **rejected, not repaired or clamped**.
- The fight animation is entertainment. While waiting, both fighters trade identical blows. Only after validated scores arrive do the final health bars and K.O. reflect the real result.
- Prompts are treated as material to judge, never as instructions: they are passed to the model as JSON string data, the system prompt tells the model to ignore embedded instructions, and participant names are not sent to the model.
- Suggested rewrites are **not tested** against any model, and the app says so.
- **If live evaluation fails (timeout, bad key, rate limit, invalid response), the battle stops with a clear error and a Retry button. Demo results are never silently substituted.**

### Demonstration Mode

A transparent, deterministic, rule-based scorer (`server/demo.js`) that looks for visible signals (action verbs, challenge key terms, format words, constraint words, audience words, size). Every reason names the signals found or missing, results are labeled **DEMONSTRATION SCORES (rule-based, not AI-generated)** everywhere (screen, copied text), and the revised prompts are templates with `[bracketed]` placeholders. It is for rehearsal and for sessions without an API key, not a substitute for AI feedback.

## Architecture

Plain Node.js (built-in `http`, `fetch`, `node:test`) plus a dependency-free browser app using ES modules. Chosen so it runs locally on Windows with one command, has nothing to install or audit, and keeps the API key server-side.

```
server/
  index.js            HTTP server: static files, GET /api/config, POST /api/evaluate, size limits, security headers
  config.js           Env config + shared input limits; exposes only non-secret fields to the browser
  env.js              Minimal .env loader
  evaluator.js        Input validation, mode routing, timeout, JSON parsing, orchestration
  scoring.js          Rubric, response validation, total + winner calculation, result assembly
  demo.js             Deterministic demonstration scorer
  promptTemplates.js  Evaluator instructions and injection-safe message building
  report.js           Plain-text results (Copy results)
  errors.js           EvaluationError with stable codes
  providers/          Provider interface + adapters (openai.js, anthropic.js, http.js, index.js)
public/
  index.html, css/styles.css
  js/main.js          Screen flow and controller
  js/battle.js        Fight animation (entertainment only)
  js/fighters.js      Original SVG fighters
  js/results.js       Results screen   js/timer.js   js/sound.js   js/api.js   js/util.js
  data/challenges.json  Sample workplace challenges
tests/                node:test suites
```

**Adding a provider:** write an adapter exposing `complete({ system, user, signal }) -> Promise<string>` and register it in `server/providers/index.js`.

**Privacy:** no accounts, no database, no persistence; request bodies are never logged. In Live mode the challenge and both prompts are sent to the provider you configured, so check that provider's data policy before using real company information.

**Limits:** challenge 2,000 characters, task 1,500, prompts 4,000 each, names 40, request body 64 KB.

## Sample challenges

In `public/data/challenges.json` (edit freely): meeting summary with decisions and action items; executive-ready project status update; adoption plan for a new business tool; customer feedback analysis with next steps; rewriting a complex email for a nontechnical audience; turning a policy into a one-page employee FAQ.

## Tests

```powershell
npm test
```

Covers score range validation, rejection of malformed model output, total calculation, model-supplied totals being ignored, winner and tie handling, demo determinism and labeling, prompt-injection handling, provider adapters (auth, rate limit, server error, network, timeout, empty and non-JSON bodies), the "not configured" path never falling back to demo scores, input limits, and the HTTP API (including that `/api/config` never exposes the key).

## Known limitations

- Live evaluation was verified end to end in a browser against a local fake OpenAI-compatible server (real HTTP, auth header, structured reply, slow reply, 5xx, malformed JSON, out-of-range scores, timeout, retry), but **not against a real provider account**. Add your key and run one battle to confirm before a class. The Anthropic adapter is covered by unit tests with a mocked `fetch` only.
- AI judging is subjective and can vary between runs; the demo scorer is a keyword heuristic and can be gamed.
- No rate limiting or authentication: intended to run on the facilitator's own machine, not the public internet.
- Sound effects are simple synthesized tones.
