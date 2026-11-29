# Bassline

Bassline helps people discover music events and find attendance groups. Assignment 2 separates the existing Python/Django application into two JSON services and a static HTML/CSS/JavaScript UI.

Live application: **https://xcieu2023ui.z1.web.core.windows.net/**.
Both services shut down when idle, so the first page after a quiet spell can take
up to two minutes; the page says it is loading and fills in by itself.

The events, accounts and groups on the live site are fictional demo content, loaded on request
(see [release verification](RELEASE_VERIFICATION.md#demo-content)).

Contents: [Run locally](#run-locally) · [Run a single service](#run-a-single-service) ·
[Tests and coverage](#tests-and-coverage) · [Environment variables](#environment-variables) ·
[Deployment and Azure setup](#deployment-and-azure-setup) · [Secrets](#secrets) ·
[What the system does](#what-the-system-does) · [Process records](#process-records) ·
[Archived Assignment 1](#archived-assignment-1) · [Copyright](#copyright)

## Run locally

From a clean clone with Docker Desktop's Linux engine running:

```text
docker compose up --build
```

Open http://localhost:8080. Compose starts Discovery, Groups, SQL Server 2022, an idempotent database initializer and stock nginx serving the same static files used in Azure. Each service has a separate restricted database login. Preserve data volumes when redeploying. [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md) documents local credentials, ports, tests/coverage and single-service operation.

The same command works in PowerShell, bash and zsh. Stop with `docker compose down`.

## Run a single service

Each service starts on its own from its folder, using a local SQLite file when
`DATABASE_URL` is unset. Python 3.13 is needed.

Linux and macOS:

```bash
cd services/discovery
python3 -m venv .venv && . .venv/bin/activate
python -m pip install -r requirements.txt
export DJANGO_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
python serve.py
```

Windows PowerShell:

```powershell
cd services\discovery
py -3.13 -m venv .venv; .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:DJANGO_SECRET_KEY = python -c "import secrets; print(secrets.token_urlsafe(48))"
python serve.py
```

Discovery answers at http://localhost:8000/health. For Groups, use `services/groups`
and, if Discovery is also running, another port (`export PORT=8001`, or
`$env:PORT = 8001` in PowerShell). Groups finds Discovery at `DISCOVERY_URL`; public
group pages and health work without it. To run one service as a container against local
SQL Server, follow [LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md#operating-a-single-service).

## Tests and coverage

In a service's virtual environment, with `DJANGO_SECRET_KEY` set as above, first run
`python -m pip install -r requirements-dev.txt`. The commands are the same in bash, zsh
and PowerShell.

In `services/discovery`:

```text
python -m coverage run --source=discovery,accounts,notifications,config --omit='*/migrations/*,*/test*.py' manage.py test discovery config --noinput
python -m coverage report --fail-under=70
```

In `services/groups`:

```text
python -m coverage run --source=groups,notifications,config --omit='*/migrations/*,*/test*.py' manage.py test config --noinput
python -m coverage report --fail-under=70
```

Result on November 29, 2026 (line coverage, SQLite, tests and migrations excluded):

| Service | Tests | Coverage | Gate |
|---|---|---|---|
| Discovery | 107 passed or skipped (1 needs SQL Server) | 88% | 70% |
| Groups | 28 passed or skipped (1 needs SQL Server) | 87% | 70% |

On SQL Server all 107 and 28 tests ran and passed on the same day, with 88% for both services.
That run, and the checks across the two services, need Docker:
`python tools/check_compose.py --project bassline-check-local`
([LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md#verification)). Browser checks are in
[ui/README.md](ui/README.md).

## Environment variables

Compose needs none of these set. The four it reads from your shell are:

| Variable | Default | Purpose |
|---|---|---|
| `UI_PORT` | `8080` | Host port of the UI, and the allowed browser origin |
| `DISCOVERY_PORT` | `8000` | Host port of Discovery |
| `GROUPS_PORT` | `8001` | Host port of Groups |
| `VERSION` | `development` | Build identity returned by `/health` |

Variables read by the services (Compose and Azure supply them):

| Variable | Service | Default | Purpose |
|---|---|---|---|
| `DJANGO_SECRET_KEY` | both | none (secret) | Signing key, separate per service |
| `DATABASE_URL` | both | local SQLite file (secret) | Own SQL Server database |
| `PORT` | both | `8000` | HTTP listen port |
| `ALLOWED_HOSTS` | both | `localhost,127.0.0.1,testserver` | Accepted host names |
| `UI_ORIGIN` | both | `http://localhost:8080` | Only browser origin allowed by CORS |
| `VERSION` | both | `development` | Deployed Git SHA |
| `DJANGO_SETTINGS_MODULE` | both | `config.settings` | Django settings module |
| `IMPORT_SPLIT_DATA` | both | empty | Optional first-import file |
| `SQLSERVER_TEST_MODE` | both | empty | Destructive test runner for disposable local databases only |
| `LOCAL_SECRETS_DIR` | both | empty | Compose credential mount |
| `DATABASE_HOST`, `DATABASE_NAME`, `DATABASE_USER` | both | empty | Used only with `LOCAL_SECRETS_DIR` |
| `SEED_TAXONOMY` | Discovery | `0` | Seed curated genres and artists |
| `TRUST_CONTAINER_APPS_INGRESS` | Discovery | `0` | Trust the Azure proxy address for rate limits |
| `LIVE_CHECK_PASSWORD` | Discovery | none (secret) | Operator command for release verification only |
| `MODERATOR_USERNAME` | Discovery | empty | Operator command that grants review permissions |
| `DEMO_ACCOUNT_PASSWORD` | Discovery | none (secret) | Operator command that loads demo content |
| `DISCOVERY_URL` | Groups | `http://localhost:8000` | Peer base URL |
| `DISCOVERY_TIMEOUT_S` | Groups | `2` (Azure sets `5`) | Timeout for every peer call |

## Deployment and Azure setup

Deployment: a pull request runs CI; merging to main runs CI again for that commit,
publishes both images to GHCR, applies Terraform, uploads the UI and checks both
`/health` endpoints. Initial setup, done once, signs in to the student subscription,
runs `python tools/azure_bootstrap.py` to create the resource group, state storage,
pipeline identity and GitHub secrets, lets the first pipeline run create the
resources, and initialises one restricted SQL user per database. The exact commands,
prerequisites and order are in [AZURE_DEPLOYMENT.md](AZURE_DEPLOYMENT.md).

CI lints/tests each service with at least 70% core coverage, validates contracts/schema/migration drift, builds images, and runs real SQL Server Compose, service-boundary, browser and infrastructure checks. CI never uses Azure SQL. Main CD requires CI at the same SHA, publishes full-SHA GHCR images, applies [Terraform](infra/README.md), uploads configured static UI files and checks both exact-version own-database health endpoints.

The `lint` job runs ruff, actionlint, hadolint and ESLint. The `security` job runs Bandit (SAST), pip-audit and npm audit (SCA), Gitleaks (secrets, full history), Checkov (Terraform) and Trivy (both service images). Every command is written out in `.github/workflows/ci.yml`; neither job uses secrets or Azure. Python scanners are pinned in `tools/requirements-security.txt`, ESLint in `tools/lint`, shared ruff rules are in `ruff.toml`.

To run the main ones locally, the same in bash, zsh and PowerShell:

```text
python -m pip install -r tools/requirements-security.txt ruff==0.14.1
python -m ruff check services tools
python -m bandit -r services tools -ll
python -m pip_audit -r services/groups/requirements-dev.txt
checkov --directory infra --framework terraform --compact --quiet --skip-download
```

[AZURE_DEPLOYMENT.md](AZURE_DEPLOYMENT.md) documents reproducible setup and subsequent pipeline-only changes. The professor's November 20 student guide supersedes the shared-class instructions: own student group, two Consumption Container Apps, two free-offer SQL databases, Storage static hosting and scoped GitHub OIDC.

[RELEASE_VERIFICATION.md](RELEASE_VERIFICATION.md) covers explicit production participation/outage checks, recovery and the selected-account moderator grant. The first November 24 run passed participation/outages but failed fixture cleanup; restoration succeeded, and the [corrected run](https://github.com/xanman04/devops_assignment/actions/runs/45387312865) passed. [Migration evidence](evidence/azure/) contains real retained rows/applied records; original November 23 startup console logs were not recovered. Local tests do not substitute for production proof.

## Secrets

No secret is stored in the repository: not in source, workflows, the compose file or the
images. Compose generates local credentials into Docker volumes, and the Azure passwords
are GitHub Actions secrets passed to Container Apps as secrets. A pattern search of the
whole Git history on November 29, 2026 (Azure storage keys and SAS links, service-principal
secrets, GitHub tokens, private keys, JWTs, database URLs) found only the made-up values used
in tests and the Assignment 1 local demo password; Gitleaks, which CI runs on the full
history, found none. No leak is known. If one
happens, the credential is rotated within 24 hours, its GitHub secret updated, and the
incident (what, when, what was done) is recorded here.

## What the system does

[Discovery](services/discovery/README.md) owns accounts, events, venues, genres, artists, follows and event reports. [Groups](services/groups/README.md) owns attendance groups, memberships, requests, messages and group notifications. Protected Groups actions validate identity/event eligibility through timed HTTP calls to Discovery; public group summaries and own-database health continue during Discovery failure.

The [static UI](ui/README.md) calls both configured API URLs. Tokens stay in memory. Group participation exercises UI to Groups to Discovery server-side calls. Venue/report moderation is independently authorized by the API; hiding a reported event uses a narrow permission. Accounts, event forms, organiser listening links, follows, the profile collection, private-group approvals and chat are supported. Persistent user image uploads are deliberately deferred (ADR 10); bundled artwork is supported.

See [SERVICE_BOUNDARIES.md](SERVICE_BOUNDARIES.md), [DATA_MIGRATION.md](DATA_MIGRATION.md), each service's openapi.json, [system.yaml](system.yaml) and ADRs 6-10 in [ADR.md](ADR.md). system.yaml lists runtime configuration and read environment variables; secrets have no public defaults. Ordered migrations run under a database lock at startup and are never edited after application.

## Process records

- [ADR.md](ADR.md): decisions. Entries 6-10 belong to Assignment 2.
- [AI_USAGE.md](AI_USAGE.md): AI use, grouped by commit, with the numbered interactions
  and dispositions inside each row.
- [COMMIT_TIMELINE.md](COMMIT_TIMELINE.md): commit and push ledger.
  [AGENTS.md](AGENTS.md) and [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md) are the working
  instructions and dated notes used with the AI assistants.

## Archived Assignment 1

The original monolith is preserved at tag archive/a1-monolith (181474919a9451414fd6a6087e6d681c8a737c0a); read that tag's README for its runtime. CI uses it only for split export/import regression. SCHEMA.md and ROUTES.md describe the historical monolith; current service models and OpenAPI documents describe Assignment 2. The separate local A1 checkout stays at recorded baseline 33bf6d10fa11cfb9a63586dcb4ab2fb33eb8d384; both checkouts share the same remote history.

## Copyright

Copyright © 2026 Xander Chen. All rights reserved.

This project is published for demonstration purposes only.
No rights to use, copy, modify, or redistribute the original project code are granted.

Third-party components and assets remain the property of their respective owners
and are subject to their own licenses and terms. In particular, Funnel Display
is licensed under the SIL Open Font License 1.1; see ui/assets/fonts/OFL.txt.
See DJ_SOURCES.md for third-party media credits and sources.
