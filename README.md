# Post Maker

AI-powered post maker for LinkedIn and X — generates human-sounding Software Engineering and AI content in 7 formats and publishes via Playwright automation.

## Features

- **7 post formats** — standard, hot-take, tutorial, common-mistake, question, comparison, thread
- **6 LLM providers** — GitHub Models, OpenAI, Anthropic, Ollama (local), Gemini, Mock/template
- **Persona + voice** — name, bio, writing style, banned phrases, few-shot examples
- **Approval workflow** — review drafts before publishing (`requireApproval` config flag)
- **Dashboard UI** — generate, approve, reject, regenerate, publish with one click
- **CLI** — full pipeline from terminal
- **Playwright publishing** — posts to LinkedIn and X without API approval
- **SQLite storage** — drafts, topics, publications, run logs, feedback
- **Dry run mode** — generate and preview without posting

---

## Quick Start

```bash
# 1. Install
npm install
npx playwright install chromium

# 2. Configure environment
cp .env.example .env
# Add your LLM credentials (see dev-corner/free-api.md for free options)

# 3. Initialize DB + seed topics
npm run cli init

# 4. Generate drafts
npm run cli generate

# 5. Launch dashboard
npm run dev
# → http://localhost:5173
```

---

## Configuration

Edit `config.json` in the project root.

### LLM

```json
"llm": {
  "provider": "github-copilot",
  "model": "gpt-4o",
  "apiKey": "optional — or set via env var"
}
```

| Provider | `provider` value | Env var (if not in config) |
|---|---|---|
| GitHub Models | `github-copilot` | `GITHUB_TOKEN` or `GITHUB_MODELS_TOKEN` |
| OpenAI | `openai` | `OPENAI_API_KEY` |
| Anthropic | `anthropic` | `ANTHROPIC_API_KEY` |
| Ollama (local) | `ollama` | — (set `llm.ollamaBaseUrl`) |
| Google Gemini | `gemini` | `GEMINI_API_KEY` |
| Mock/template | `mock` | — |

See `dev-corner/free-api.md` for free options.

### Persona

```json
"persona": {
  "name": "Your Name",
  "bio": "Senior Software Engineer at ...",
  "writingStyle": "Direct, practical, slightly opinionated",
  "avoidPhrases": ["game-changer", "leverage", "synergy"]
}
```

### Content

```json
"content": {
  "postsPerDay": 1,
  "tone": "clear, practical, senior-engineer, human",
  "hashtagsEnabled": true,
  "includeCTA": true,
  "avoidRecentTopicDays": 7,
  "postFormats": ["standard", "hot-take", "tutorial", "common-mistake", "question", "comparison"]
}
```

### Publishing

```json
"publishing": {
  "dryRun": true,
  "mockPublish": true,
  "requireApproval": false,
  "timezone": "Asia/Kolkata",
  "enabledPlatforms": ["linkedin", "x"],
  "xThreadMode": false
}
```

`dryRun: true` → generate only, no publishing.  
`mockPublish: true` → fake publish (returns mock URLs, no real network calls).  
`requireApproval: true` → only `approved` drafts get published; use dashboard Approve button.

### Character limits

```json
"limits": {
  "x": { "min": 120, "max": 260 },
  "linkedin": { "min": 300, "max": 1200 }
}
```

---

## Few-Shot Examples

Add your own best posts to `examples.json` in the project root to guide the LLM's voice:

```json
[
  {
    "format": "hot-take",
    "platform": "linkedin",
    "text": "Unpopular opinion: ..."
  }
]
```

---

## CLI Commands

```bash
npm run cli init                         # Create config + seed 10 sample topics
npm run cli add-topic "Topic title" -c ai   # Add a topic (categories: ai, software-engineering, career, systems)
npm run cli list-topics                  # List all topics
npm run cli generate                     # Generate drafts (no publishing)
npm run cli publish                      # Publish all pending drafts
npm run cli publish --id <draftId>       # Publish a specific draft
npm run cli run-daily                    # Full pipeline: generate + publish
npm run cli report                       # Show recent post summary
npm run cli report --last 20
```

---

## Dashboard

```bash
npm run dev    # Starts API (port 8787) + Vite dev server (port 5173)
```

**Posts page** — filters: all / generated / approved / published / rejected. Actions per card: Publish, Approve, Reject, Regenerate, Copy.

**Topics page** — add and delete topics by category.

---

## Publishing (Playwright)

Set `dryRun: false` and `mockPublish: false` in `config.json`, then add credentials to `.env`:

```
LINKEDIN_EMAIL=your@email.com
LINKEDIN_PASSWORD=yourpassword

X_USERNAME=yourusername
X_PASSWORD=yourpassword
```

On first run a browser window opens. Complete 2FA manually if prompted — the session is saved in `data/sessions/` for future runs.

> **Security:** Never commit `data/sessions/` or `.env`.

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/config` | Active config (API key redacted) |
| `GET` | `/api/posts` | All drafts with summary stats |
| `POST` | `/api/posts/:id/publish` | Publish a draft |
| `POST` | `/api/posts/:id/approve` | Approve a draft |
| `POST` | `/api/posts/:id/reject` | Reject a draft |
| `POST` | `/api/posts/:id/regenerate` | Regenerate a draft |
| `POST` | `/api/generate` | Trigger generation pipeline |
| `GET` | `/api/topics` | List topics |
| `POST` | `/api/topics` | Add a topic |
| `DELETE` | `/api/topics/:id` | Delete a topic |
| `GET` | `/api/feedback` | Feedback records |
| `POST` | `/api/feedback` | Save feedback |

---

## Tests

```bash
npm test
```

Covers: quality gate, topic selection, repository layer (in-memory SQLite).

---

## Production Build

```bash
npm run build    # TypeScript + Vite bundle
npm start        # Express serves API + dashboard on port 8787
```

---

## Project Structure

```
src/
  cli/            Commander.js CLI
  server/         Express API server
  core/           Orchestrator + policies
  topics/         Topic selector
  content/        LLM client, prompt builder, humanizer, quality gate, examples loader
  platforms/      Formatter + Playwright publishers (LinkedIn, X)
  storage/        SQLite db, migrations, repositories
  config/         Config schema + loader
  observability/  Pino logger
  types/          Domain types
web/
  src/
    api/          Typed API client
    pages/        PostsPage + TopicsPage
tests/            Vitest tests
dev-corner/       Requirements, roadmap, notes
data/             SQLite DB + browser sessions (gitignored)
config.json       Runtime configuration
examples.json     Few-shot examples for prompts
.env              Credentials (gitignored)
```
