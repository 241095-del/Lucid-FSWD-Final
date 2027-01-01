# LUCID — examination candidate / start here

This is the supplied Lucid starter plus an AI-assisted implementation. Original lockfile and atlases are retained. Not a claim of all 150 marks.

## Windows local (fast path)
1. Stop the OLD server with Ctrl+C. Keep the original folder/database/exports.
2. Extract this archive to a separate folder, open its Lucid folder in VS Code. Optionally copy ONLY your old exports and screenshots into student-evidence. Do not copy credentials, node_modules, generated builds or databases into the final submission.
3. Run `npm.cmd ci`, `npm.cmd run check`, `npm.cmd run build`, `npm.cmd test`, then `npm.cmd start`. Open http://localhost:3000.
4. Sign in as keeper, iris and echo in 3 separate browser profiles, using the documented local fixture passwords. Same fresh dive ID in each. Keeper chooses world/mode and rehearsal or official; guides act; keeper publishes. Record screenshots. Use a new dive for each test.
5. Terminal 2: `node scripts/field.cjs data/canal.json exam-canal`, `node scripts/replay.cjs exports/exam-canal.json`, `node scripts/lenses.cjs exports/exam-canal.json`.
6. For Tidal stop server, use in Terminal 1:
```powershell
$env:ATLAS_FILE="data/tidal.json"
$env:DB_FILE="tidal.sqlite"
npm.cmd start
```
   Terminal 2:
```powershell
$env:ATLAS_FILE="data/tidal.json"
node scripts/field.cjs data/tide.json exam-tide
node scripts/replay.cjs exports/exam-tide.json
node scripts/lenses.cjs exports/exam-tide.json
```
   Fresh shell for Lantern; don't mix databases.

## Exact policy laboratory
```powershell
node scripts/certify.cjs data/lantern.json silent catalogue
node scripts/certify.cjs data/tidal.json echo certificate
node scripts/check-certificate.cjs data/lantern.json evidence/lantern-silent.json
node scripts/check-certificate.cjs data/tidal.json evidence/tidal-iris-amended.json
node scripts/check-certificate.cjs data/lantern.json evidence/altered-certificate.json
```
The last command must reject. If saving output in Windows PowerShell 5, use `Out-File -Encoding utf8` (BOM can affect Node JSON parsing; use Node to write artifact or PowerShell 7 UTF8NoBOM). The complete atlas comparisons and ten verified certificates are already in evidence. Import a third atlas as keeper in Laboratory, or validate from CLI: `node scripts/certify.cjs data/generated-241095.json silent validate`. To operate a newly imported atlas, save its supplied JSON and restart a dedicated service with ATLAS_FILE and a new DB_FILE. Browser import persists canonical content under a revision; it does not hot-swap a live dive.

## Concurrency, history, and workload (Lantern only)
```powershell
node scripts/race.cjs
node scripts/history-check.cjs exports/concurrent-history.json
node scripts/history-check.cjs exports/concurrent-invalid.json
node scripts/workload.cjs
```
The invalid history must be rejected. The workload pre-opens 150 independent dives, performs 100 warm-up reads, 150 concurrent pairs (300 calls), 100 retries, 100 historical reads, 20 analysis calls, and 980 live reads. No real failure experiment is claimed. Browser test source is scripts/browser_journey.py (requires Python Playwright and a browser executable; set CHROMIUM_PATH if needed). If unavailable, complete manual three-profile demo.

## Archive
After Lantern rehearsal publication, POST as keeper to /api/dive/<id>/corrections:
```json
{"world":"D","start":1,"end":3,"tiles":["----","++++"],"reason":"First appeal"}
```
then:
```json
{"world":"D","start":2,"end":4,"tiles":["XXXX","++++"],"reason":"Second appeal"}
```
GET /api/dive/<id>/interpretation?sequence=0, 1, 2; add &beat=2 for a single beat. The Archive tab reads differing sequences. GET corrected-plan?sequence=2&channel=iris for new policy search; original journal never changes.

## Docker (only if available)
See README.md. The Compose blueprint includes two APIs, NGINX, PostgreSQL, Redis, two workers, Prometheus and Grafana. Network deployment requires Docker/Compose and actual credentials created by setup. No verified Docker/real PostgreSQL/Redis execution is claimed here. Do not spend the entire exam installing tooling.

## Submission
Retain README, this guide, package-lock, source, tests, data, ops, .github, evidence, PDF and your own screenshots/journals/appeal. Do not submit node_modules, dist, public, .env, SQLite database or credentials. After adding your own evidence, rename archive to your actual roll number. The supplied user logs mention PC account 241095; confirm your roll number rather than assuming it. Submit only via course channel.
