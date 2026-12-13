# Contributing to Aqion VoiceAgent AI

Thanks for helping improve this studio. By participating, you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Report a bug

1. Check [open issues](https://github.com/Jaferdecodesai/AqionVoiceAgentAI/issues) for an existing report.
2. Open a bug report with the [bug template](.github/ISSUE_TEMPLATE/bug_report.md).
3. Include the Node.js version, browser, steps to reproduce, what you expected, and what happened. Screenshots of the builder or demo help when the problem is visual.
4. Do not paste `HF_TOKEN`, `AGENT_INTERNAL_SECRET`, SMTP passwords, or call transcripts that contain someone else's personal data.

Security vulnerabilities are not bugs for the public tracker. Follow [SECURITY.md](SECURITY.md).

## Suggest a feature

Open a feature request with the [feature template](.github/ISSUE_TEMPLATE/feature_request.md). Describe the client-demo problem, the change you want, and how you would confirm it works. This repository does not publish a roadmap in code.

## Set up a development copy

Requirements and environment variables are in the [README](README.md#local-setup). The short version:

```bash
git clone https://github.com/Jaferdecodesai/AqionVoiceAgentAI.git
cd AqionVoiceAgentAI
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:5173`. Use `npm run dev` for the Express API and the Vite app together. `npm run dev:vite` and `npm run preview` serve the client only, so research, knowledge extraction, voice sessions, and email routes are unavailable. A live call also needs the Python agent from `agent/`.

## Tests and lint

There is no separate lint script. Before you open a pull request, run:

```bash
npm test
npm run test:agent
npm run build
```

`npm test` covers the public-page address guard, the six-language route table, HTML extraction, and the post-call result shape. `npm run test:agent` covers the Python route table, prompt, and analysis. Neither test downloads a speech or language model. Describe any manual checks you did in the pull request.

## Branch and pull request flow

1. Branch from `main`.
2. Keep the change focused. A bug fix and an unrelated feature belong in separate pull requests.
3. Open a pull request against `main` and fill in the pull request template.
4. Do not commit `.env`, `.env.local`, or any file that contains a real credential. `.env.example` stays tracked and uses placeholders only.
5. Do not rewrite published git history or force-push shared branches.

## Commit style

Write the subject in the imperative mood, as an instruction for what the commit does:

```
Add a health check note to the deployment guide
```

Keep the subject specific. Use the body when the reason is not obvious from the diff. One logical change per commit.
