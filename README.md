# Campus Tracer

Campus Tracer is a campus mentoring and growth tool. The frontend provides calm, explainable views for students, mentors, and coordinators. It is not a grading or commit-ranking system.

## Run the frontend demo

Requirements: Node.js 20.19+ or 22.12+ and npm.

```powershell
cd client
npm install
npm run dev
```

The demo uses synthetic data for 60 students and does not connect to GitHub, MongoDB, Redis, or an AI provider. The student, faculty, coordinator, and system administrator views can be switched from the workspace selector.

## Frontend configuration

Copy `client/.env.example` to `client/.env` to override defaults:

| Variable | Purpose | Default |
| --- | --- | --- |
| `VITE_DATA_SOURCE` | Select `mock` or the future `http` adapter | `mock` |
| `VITE_API_BASE_URL` | Base origin for the future `/api/v1` service | empty |

Never put credentials, GitHub tokens, or server secrets in a `VITE_` variable. Browser authentication is designed for an HttpOnly cookie session and CSRF header.

The HTTP adapter expects the versioned DTO contract in [`shared/openapi.yaml`](./shared/openapi.yaml). It cannot be used until the backend is implemented and approved.

## Validation

```powershell
cd client
npm run lint
npm test
npm run build
```

The adapter contract suite validates matching response shapes from the mock and HTTP adapters.

## Project structure

- `client/` — React + Vite frontend, mock/HTTP gateway, accessible UI, and PWA app shell.
- `server/` — backend structure placeholder; server implementation is deferred until the frontend is approved.
- `shared/` — versioned OpenAPI contract and browser-safe Zod DTO schemas.
- `docs/` — product requirements, technical design, and the frontend delivery plan.

The MongoDB seed script and production environment variables will be added with the backend stage. AI insights and the leaderboard remain disabled until institutional approval.
