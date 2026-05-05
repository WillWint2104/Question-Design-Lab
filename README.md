# Question Design Lab

A spec-convergence tool that feeds locked question-type specs into Lesson Forge.

## Setup

```bash
npm install
cp .env.local.example .env.local
# edit .env.local, paste your Anthropic API key
npm run dev
```

The Lab runs at `http://localhost:5174` by default.

`.env.local` is gitignored. Never commit your API key.

## Workflow

### 1. Import
Drop screenshots and PDFs of real Lesson Forge–style questions into the drop zone.
Claude extracts every question, classifies each into one of the six types, and adds
them to the per-type queue. Click any type tile to start evaluating that type.

### 2. Evaluate
Per active type, the loop is:
1. Click **Generate Round 1** — Claude produces 5 questions using the starter prompt
   plus your extracted references.
2. The 5 questions render side-by-side using the **exact Lesson Forge renderers**.
   Each card shows the question and the answer.
3. For each card, click **Pass** or **Fail** and write a reason. The reason is
   how the prompt gets refined — be specific.
4. Star ⭐ any pass you'd want as a fixture. You'll need around 3 starred
   examples by lock time.
5. Click **Refine prompt** to update the generation prompt from your feedback.
   The prompt panel highlights what changed.
6. Click **Generate Round N+1** for another batch. Round history is in the
   collapsible right sidebar.
7. When two rounds run clean (5/5 ×2), the **Lock** button highlights green.
   You decide when to lock.

The loop is human-driven. The Lab never auto-locks.

### 3. Locked
Each locked type shows round count and an **Export spec** button.
The exported `spec-<type>.json` contains:

- `generation_prompt` — the refined prompt from the final round
- `qa_rubric` — `data_checks` and `visual_checks` derived from your fail reasons
- `fixtures` — your starred questions (canonical reference for Lesson Forge)
- `fail_patterns` — every fail reason you wrote
- `pass_patterns` — every pass reason you wrote

Import this JSON into Lesson Forge.

## Session save / load

The strip below the tabs has **Save session** and **Load session** buttons.
A session JSON captures everything: extracted refs, every round's prompt and
ratings, starred fixtures, locked specs. Save before closing the browser —
state is in-memory only.

## Renderer parity

`src/App.jsx` contains the Lesson Forge renderers pasted verbatim from
`Lesson-forge:develop@src/App.jsx`. The block from `MathExpr` down through
`QuestionCard` must stay byte-identical to Lesson Forge.

When Lesson Forge changes, manually re-sync this section. The Lab section is
below the comment banner and can evolve independently.

The PR template includes a checklist for renderer-parity changes — use it.

## Branching and PRs

- `main` — production-ready, every commit deployable
- `develop` — integration branch, work merges here first
- Feature branches: `feat/<short-name>` off `develop`
- Fix branches: `fix/<short-name>` off `develop`
- Sync branches (Lesson Forge renderer updates): `sync/lf-<commit-hash>`

PRs target `develop`. Merge `develop` into `main` only when a set of changes
is ready to ship.

CI runs `vite build` on every PR — must pass before merge.

CodeRabbit reviews are configured at the repo level. Address its suggestions
in the PR before requesting human review.

## Project structure

```
question-design-lab/
├── .github/
│   ├── pull_request_template.md
│   ├── CODEOWNERS
│   └── workflows/
│       └── build.yml
├── src/
│   ├── App.jsx          # Single-file app — renderers + Lab UI
│   └── main.jsx
├── index.html
├── package.json
├── vite.config.js
├── .env.local.example
├── .gitignore
└── README.md
```

## Notes

- API calls go directly from the browser to `api.anthropic.com` via the
  `anthropic-dangerous-direct-browser-access` header. This is fine for a
  single-developer internal tool. Don't expose this build to untrusted users.
- The model is hardcoded to `claude-sonnet-4-20250514` (matches Lesson Forge).
- PDFs and images are sent base64-encoded in the user message.
