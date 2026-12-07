# OPSMATRIX — PRODUCTION ACTIVATION RUNBOOK

*Written 2026-08-26. Everything in the code is already built, tested, and
dormant — this runbook is the list of one-time human steps (accounts,
secrets, dashboard switches) that turn it on. Follow it top to bottom; each
section says how to verify before moving on. Companion docs:
`PRODUCTION_READINESS_REPORT.md` (why), `PRODUCTION_ROADMAP.md` (the plan
this executes).*

**The mode rule, one more time:** a build with no `VITE_SUPABASE_*` env vars
is LOCAL mode — the demo, unchanged forever. Cloud mode only exists in
builds you create through the steps below. Nothing here risks the demo.

---

## 0. Accounts & MFA (do this first, ~30 min)

Turn on MFA (authenticator app, save recovery codes somewhere offline) on:

- [ ] **GitHub** (github.com → Settings → Password and authentication)
- [ ] **Cloudflare** (dash.cloudflare.com → My Profile → Authentication)
- [ ] **Supabase** (supabase.com → Account → Security)
- [ ] **Anthropic Console** (console.anthropic.com → Settings)
- [ ] The **email account** behind all of the above (it can reset everything)
- [ ] Domain registrar, when you buy the domain

Repo hardening (github.com → the repo → Settings):

- [ ] Code security → enable **Secret scanning** + **Push protection** + **Dependabot alerts**
- [ ] Branches → protect `main`: require a pull request + require status checks
- [ ] **Make the repository private** — do this only AFTER Cloudflare Pages is
      deploying (section 3), because the free GitHub Pages demo requires a
      public repo. If keeping a public demo matters, the cleaner end-state is
      a separate tiny public repo that holds only the built demo.

## 1. Supabase — three projects (~45 min)

Create THREE projects at supabase.com (org: your company; region: a US
region, same for all three): `opsmatrix-dev`, `opsmatrix-staging`,
`opsmatrix-prod`. For EACH project:

1. **SQL Editor** → run every file in `supabase/migrations/` in numeric
   order — `0001_init.sql`, `0002_production.sql`, `0003_planstudio_store.sql`,
   and anything numbered after them (each should end "Success"). New
   migrations land over time; a project is current only when it has run
   them ALL.
2. **Authentication → Sign In / Up**: turn **"Allow new users to sign up" OFF**
   (staging AND production — OpsMatrix is invite-only: every account is
   provisioned by you, never self-created; the app's sign-in screen matches).
   Leave "Confirm email" ON for staging/production (OFF is fine for dev).
3. **Authentication → Multi-Factor**: ensure **TOTP** is enabled (it is by
   default). The app enforces enrollment for directors.
4. Note the **Project URL** and **anon public key** (Settings → API) — these
   are the `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` for that
   environment. The **service_role key is never used anywhere client-side —
   don't copy it into anything except step 2's function secrets.**

**Production only:** Settings → upgrade to a paid plan, then Database →
Backups: confirm daily backups; enable **PITR**. Put a quarterly "restore
rehearsal" reminder in your calendar (restore into a scratch project,
confirm rooms are there, delete the scratch).

**Verify (staging):** run the isolation proof against a scratch copy —
locally: `psql <staging-connection-string>` is NOT the way (never run the
test against a live project); instead spin the scratch database the test
header describes, or simply trust CI once section 4 wires it. Minimum
manual check: create two accounts/two orgs in the app later (section 5) and
confirm neither sees the other's rooms.

## 2. Anthropic — keys with guardrails (~20 min)

In console.anthropic.com:

1. Create three **workspaces**: `opsmatrix-dev`, `opsmatrix-staging`,
   `opsmatrix-prod`, each with its own **API key** and a **monthly spend
   limit** (start: dev $25, staging $50, prod to taste).
2. Note: the app pins `claude-fable-5`, which requires the standard 30-day
   data retention — relevant only if a customer's procurement asks about
   zero-data-retention (answer per the readiness report §10/M5).

Deploy the proxy to EACH Supabase project. Run from the repo root on a
machine with the repo checked out; use `npx supabase@latest …` (global npm
install of the CLI is not supported — npx fetches it on demand). One-time:
`npx supabase@latest login` (opens the browser).

```bash
npx supabase@latest functions deploy claude-proxy --no-verify-jwt --project-ref <PROJECT_REF>
# THE KEY RITUAL — learned the hard way on staging. Anthropic shows a key
# exactly ONCE at creation; a bad copy at that moment is unrecoverable, so:
# mint the key fresh in the console, use the dialog's COPY BUTTON, and paste
# it here while the dialog is open. This block sanitizes the paste to
# printable ASCII (clipboards smuggle invisible characters), VERIFIES the
# key against Anthropic, and stores it ONLY on success — never trust an
# unverified paste:
read -r -s -p "Anthropic API key for this environment: " AK; echo
AK=$(printf '%s' "$AK" | tr -cd '\41-\176')
STATUS=$(curl -s -o /dev/null -w "%{http_code}" https://api.anthropic.com/v1/messages \
  -H "x-api-key: $AK" -H "anthropic-version: 2023-06-01" -H "content-type: application/json" \
  -d '{"model":"claude-fable-5","max_tokens":1,"messages":[{"role":"user","content":"hi"}]}')
echo "key check: $STATUS"
if [ "$STATUS" = "200" ]; then
  npx supabase@latest secrets set --project-ref <PROJECT_REF> \
    ANTHROPIC_API_KEY="$AK" \
    ALLOWED_ORIGINS=<that environment's page origins, comma-separated> \
    AI_MONTHLY_TOKEN_BUDGET=20000000
else
  echo "NOT STORED (status $STATUS) — mint a fresh key and run this block again"
fi
unset AK STATUS
```

The proxy PINS the model server-side (default `claude-fable-5`) — users
cannot pick a model; set the optional secret `FORCE_MODEL` to change it
(empty string = allow client-selected models, not recommended). After any
change to `supabase/functions/claude-proxy/index.ts`, redeploy with the
same `functions deploy` command — secrets are kept across deploys.

`ALLOWED_ORIGINS` — dev: `http://localhost:5173,http://localhost:4173`;
staging/production BEFORE Cloudflare exists: set the deliberate placeholder
`https://pending.invalid` (no browser can call the proxy until section 3
replaces it with the real origins, e.g. `https://staging.opsmatrix.app` /
`https://opsmatrix.app,https://www.opsmatrix.app`).

**Verify (per project):**
`npx supabase@latest secrets list --project-ref <PROJECT_REF>` shows the
three names (digests only — values are never displayed), and

```bash
curl -s -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/claude-proxy" \
  -H "Origin: <one origin you allowed>" -H "content-type: application/json" -d '{}'
```

→ the JSON `"Sign in to OpsMatrix to use Max."` 401. (The Origin header
matters: without one that matches ALLOWED_ORIGINS you'll see the 403
origin message instead — that's the CORS fence doing its job, not a
deploy failure.)

## 3. Cloudflare Pages (~30 min)

1. Cloudflare dashboard → Workers & Pages → **Create → Pages → Direct
   upload is NOT needed** — the GitHub workflows push builds; just create the
   project named e.g. `opsmatrix` (any first upload works; the workflows
   overwrite it).
   Simplest path: `npx wrangler pages project create opsmatrix` locally.
2. Create an **API token** (My Profile → API Tokens → **Create Custom
   Token** — skip the over-broad templates): exactly ONE permission row,
   `Account → Cloudflare Pages → Edit`; Account Resources = Include → your
   specific account; no zone rows; leave IP filtering blank (GitHub runner
   IPs rotate) and TTL blank (or ~1 year with a rotation reminder). That is
   everything `wrangler pages deploy` needs. Note your **Account ID** too.
3. Custom domain (when bought): Pages project → Custom domains → add
   `opsmatrix.app` (production = the `main` branch deployment) and
   `staging.opsmatrix.app` (the `staging` branch alias). HTTPS + certs are
   automatic; HSTS is already in `public/_headers`.
4. The CSP in `public/_headers` ships **Report-Only**. After a clean week in
   staging (no violations in the browser console), rename the header to
   `Content-Security-Policy` to enforce.

## 4. GitHub environments & branches (~20 min)

1. Repo → Settings → **Environments**: create `staging` and `production`.
   On `production`, add **Required reviewers: you** — every production
   deploy then waits for your approval click.
2. In EACH environment add secrets:
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   (that environment's values; optionally `VITE_SENTRY_DSN`, section 6)
   and a variable `CLOUDFLARE_PAGES_PROJECT` = the Pages project name.
3. Branches (after merging this work to `main`):
   ```bash
   git checkout main && git pull
   git branch staging && git push -u origin staging
   git branch develop && git push -u origin develop
   ```
4. Flow from now on: feature branches → PR into `develop` (daily work) →
   merge `develop` into `staging` (auto-deploys staging; QA there) → merge
   `staging` into `main` (production deploy, behind your approval).
   The old GitHub Pages workflow keeps deploying `main` as the LOCAL-mode
   public demo until you retire it or make the repo private.

**Verify:** push to `staging` → the "Deploy staging" action goes green → the
staging URL shows a **sign-in screen** (cloud mode). The GitHub Pages demo
still shows the app directly (local mode).

## 5. First cloud smoke test (staging, ~30 min)

On the staging URL:

1. Create an account → **create the organization** → you're the director →
   the app requires **two-step verification**: scan the QR, enter the code.
2. Land in the app → bottom-right pill should reach **"☁ Saved to your
   organization"**.
3. Import a room list or run `?demo=1` data → make an edit → open the same
   account in a second browser → the edit appears (sync).
4. Upload a floor plan → the key row says **"AI reading is included with
   your OpsMatrix account"** → the read works (that's the proxy; check
   Supabase → Table editor → `ai_usage` gained a row with token counts).
5. Invite flow: as director generate an invite (24-char code), redeem it in
   a fresh browser/account, confirm the role's powers (staff = view-only
   pill, no sync-up).
6. Cross-tenant check: second account creates its OWN org → sees none of
   org 1's data.
7. Classic (`/classic.html` on staging): signed-in session syncs and Max
   works through the proxy (Admin Settings shows a placeholder key —
   expected; the real key never exists in the browser).

## 5.5 Administering users (the OpsMatrix-staff view, pilot edition)

OpsMatrix is **invite-only**: no one can create their own account. Until an
in-app super-admin console exists (roadmap), the Supabase dashboard IS your
staff console — only you can reach it, behind your dashboard MFA.

- **Create a customer's first account (their director):** Authentication →
  Users → **Add user** → email + a generated password + "Auto Confirm User".
  Hand them the credentials; on first sign-in they create their organization
  and are required to set up two-step verification.
- **Their teammates — from inside the app (2026-12-07):** the Admin opens the ☁
  status pill → **＋ Add a teammate** → name, email, Scheduler or View only, a
  suggested password → **Create login**. The teammate signs in and is in the
  organization: no dashboard, no code. This needs the `create-teammate` server
  function switched on ONCE per Supabase project (it has no secrets of its own):
  - from a computer with the repo:
    `npx supabase@latest functions deploy create-teammate --no-verify-jwt --project-ref <PROJECT_REF>`
  - or from any browser, an iPad included: Supabase dashboard → **Edge
    Functions** → deploy a new function **via the editor** → name it exactly
    `create-teammate` → paste the whole of
    `supabase/functions/create-teammate/index.ts` → Deploy. If the function's
    settings show a "Verify JWT" switch, turn it OFF (the function checks the
    caller itself: a two-step-verified director, own organization only).
  Until it is switched on, the form says so in plain words and opens the
  invite-code way below, which keeps working.
  **Check it** (no sign-in needed): open
  `https://<PROJECT_REF>.supabase.co/functions/v1/create-teammate?check=1` in a
  browser. `"ready":true` = it can create logins. `"ready":false` comes with the
  reason; `42501 permission denied` means the admin key's database role was never
  granted the tables — run `supabase/migrations/0005_data_api_grants.sql` in the
  SQL Editor (safe to run again; re-run it after any migration that creates a
  table), then open the check again. If **Create login** ever fails, the card
  shows the same reason in brackets after the plain sentence.
- **Their teammates — the older way:** two halves, both required — YOU create the login the
  same way, and THEIR DIRECTOR creates an invite code in the app (the ☁
  status pill, bottom-right → **Invite a teammate** → pick supervisor/staff
  → code). The teammate signs in with the credentials and enters the code;
  codes are single-use and expire in 7 days.
- **Password resets:** dashboard → Users → the user → "Send password
  recovery" (self-serve reset is a roadmap item).
- **Where sign out lives:** the ☁ pill menu on hub pages, and the "Sign out"
  item at the bottom of the classic sidebar. Signing out removes the org's
  data from that device.

## 6. Monitoring (~15 min)

1. Create a free Sentry project (browser JS) → copy the DSN into the
   `VITE_SENTRY_DSN` secret of `staging` and `production` environments.
   Local/demo builds never load Sentry at all.
2. Throw a test error in staging (`log.error("sentry test", new Error("x"))`
   from the console) → confirm it arrives.
3. Cloudflare Pages → notifications: enable deploy-failure emails.
   Supabase → Reports: glance weekly (auth + DB size). Anthropic Console →
   spend alerts on each workspace.

## 7. Go-live checklist

- [ ] Sections 0–6 all verified in **staging**
- [ ] Production Supabase: migrations applied, PITR on, TOTP on
- [ ] Production proxy deployed with production key + origins + budget
- [ ] `production` GitHub environment: secrets set, required reviewer set
- [ ] Domain live on the Pages project, HTTPS green
- [ ] Repo private (or the split-demo decision made)
- [ ] Merge `staging` → `main`, approve the deploy, run the section-5 smoke
      test against PRODUCTION with a real account
- [ ] Onboard the pilot organization personally (create org with them,
      import their room list together, enroll their director's MFA)
- [ ] Watch Sentry + `ai_usage` + Supabase logs daily for the first week

## 8. Rollbacks & recovery

- **Bad frontend deploy:** Cloudflare Pages → Deployments → previous
  deployment → **Rollback** (instant). Or revert the commit on `main`.
- **Bad migration:** never edit an applied migration; write a new one that
  reverses it, rehearse on staging first. Worst case: PITR restore.
- **Data mistake by a customer:** PITR to a scratch project, export the org's
  workspace rows, hand-restore. (Their own Scope → Data backup file is the
  fast path when they have one.)
- **Leaked/suspect Anthropic key:** Console → revoke + reissue → update the
  ONE function secret (`supabase secrets set …`) → done; no client ships a key.
- **Leaked Cloudflare/Supabase credential:** rotate in that dashboard;
  update the GitHub environment secret.
- **Full restore point of the pre-production codebase:** commit `3b4b50d`
  (tag `pre-production-hardening` exists locally on the dev machine).

## 9. What is deliberately NOT in this first deployment

Documented so nobody mistakes absence for oversight (all tracked in
`PRODUCTION_ROADMAP.md` long-term items): per-field/role write granularity
(v1 syncs whole stores; staff are view-only, directors+supervisors write),
SSO/SAML, in-app audit-log viewer (rows are collected from day one),
Sentry on classic.html (hub only for now), enforced CSP (report-only first),
the `aal2` RLS policy for director writes (enable after every director has
enrolled MFA — the SQL is written, commented, at the bottom of
`0002_production.sql`), and retiring the old React scheduler at `/`.
