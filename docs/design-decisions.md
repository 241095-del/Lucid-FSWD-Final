# Architecture decisions and AI assistance
## ADR-001: Reachable, globally shared policy histories
Decision: enumerate reachable local histories jointly; a variable binds every incident world. Reject an X or consecutive miss as soon as both roles' actions become known. Keep vector order by sorted world ID, including parallel observationally identical cases. Retain lexicographically smallest table per vector. Alternatives: per-world decisions (invalid), full table enumeration including unreachable rows (duplicates).
Trade-off: exponential worst case; bounded atlas input and small supplied instances, but policy jobs are synchronous and not cancellable.

## ADR-002: Exact lottery using a complemented packing LP
Decision: complement S by M=1+sum(weights), so all entries are positive. For each world constrain sum of complemented scores times x <= 1, maximize sum x, normalize x by its sum to obtain p. Dual multipliers normalize to q. Original value M-1/sum(x). Exact reduced BigInt fractions, Bland-style pivot selection. Dominated rows excluded only from the LP, not catalogue. Independent verifier simulates policies and searches all reachable assignments for a violation; upper score bound is accumulated score plus remaining weights.
Trade-off: exact rational arithmetic trades CPU for provable equality. No floats in final certificates.

## ADR-003: Beat reference, atomic receipt, immutable cache
Decision: guide chooses against stable beat, not partner's journal version. Atomic transaction under per-dive PostgreSQL advisory lock, same accepted command reuses snapshot receipt and draw. Guide projection includes own submitted flag but not other's pending status; guide-visible logical version changes only with own action/beat. Cache uses dive and committed immutable version, with head checked in database before lookup. Raw cached records are server-only, role projection always applied. Archive uses append-only sequence and replays from first beat.
Trade-off: head lookup adds database cost but avoids stale/polluted historical reads. SQL.js local transactions serialize globally. Network locks not tested.

## Engineering record
AI assistance was used to inspect the exam and starter, implement scoring search/certificate verification, transaction and projection fixes, official draw, corrections, tests, workload, and packaging. Verifications are actual local build/test commands and independent evidence files. During local validation a 201/200 status mismatch caused history and workload harness failures; corrected command success code to 200. Original retry compared deserialized input to DTO undefined fields; normalized comparison. Retest evidence is recorded. A later Chromium run completed all three journeys. Captures are in evidence/browser. No unsupported deployment claims.

## Remaining acceptance criteria
- Real PostgreSQL and Redis integration, two-replica failure/recovery, pending claims, fencing/resumable optimization, network alerts, rollback, backup restoration and index before/after benchmark remain.
- Full paired browser isolation experiment (payload/storage/download/event pair comparisons), reconnect after expiry, auth revocation, stream resume cursor, exact independent full small-vector catalogue comparison, disputed minimal-world subset and generated discrepancy tests remain partial.
- Browser import stores validated revision but a separate process is needed for a new live atlas. Archive replays are synchronous; corrected projections are not durable outbox jobs. Original publication and archive sequence evidence are separate.
- Private GitHub repository, approved environment, image scanning, registry publication, actual release and live appeal require the student's environment.
