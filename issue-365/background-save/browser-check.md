# #365 browser check, 18 Nov 2026

`next build` + `next start` of `yorha/bogor-run-background-save` (headless Chromium 1280x800, then 390x844), against a
local anonymous Convex backend running the branch's `convex/` (unchanged from `main`). Signed in as a made-up player
through a temporary, uncommitted email sign-in on that local backend: the Convex dev deployment only offers Google
sign-in, which a headless browser cannot complete.

1. **Restart during the session check.** `/api/auth/get-session` answers 2.5 s late. Run 1 crashes, "Main lagi" is
   pressed 560 ms later (the runtime's 500 ms crash guard), so the restart lands inside `signedIn()`. On `main` this run
   is never sent. Here run 1's `submitRun` leaves 3.4 s after the restart and is saved; run 2 crashes and is saved too.
2. **Late failure.** Run 3's `submitRun` is dropped (`net::ERR_INTERNET_DISCONNECTED`) 1.5 s after it is sent, by which
   time run 4 has started. Nothing shows mid-run (`2-run-4-running-no-interruption.png`). Pausing run 4 opens the board
   with the notice (`3-paused-late-failure-notice.png`):

       PUTARAN SEBELUMNYA · SKOR 56
       Skor belum tersimpan karena koneksi terputus.
       Coba simpan lagi

   "Coba simpan lagi" sends run 3 again and the notice turns into "Tersimpan · rekor minggu ini tetap 56 (#1)"
   (`4-paused-retry-saved.png`, `5-paused-retry-saved-390.png`).

Script log (times UTC):

```
15:47:21.941 run 1 started
15:47:26.306 run 1 crashed, restarted after 560 ms; submits so far: 0
15:47:29.601 run 2 crashed
15:47:29.661 submitRun sent 56 381          <- run 1, sent after the restart
15:47:29.756 submitRun sent 56 381          <- run 2
15:47:29.757 submitRun answer ok, week rank 1
15:47:29.904 submitRun answer ok, week rank 1
15:47:30.815 run 3 started
15:47:34.067 submitRun sent 56 381          <- run 3
15:47:34.573 run 3 crashed, run 4 started
15:47:35.569 mutation failed net::ERR_INTERNET_DISCONNECTED
15:47:36.954 submitRun sent 56 381          <- run 3 again, from "Coba simpan lagi"
15:47:37.054 submitRun answer ok, week rank 1
```

`gameRuns` for that player afterwards: three rows, one per finished run (each crashed at the first obstacle, hence the
same score and length).

| seed | issuedAt | submittedAt | endTick | score |
|---|---|---|---|---|
| 306027009 | 1795016841356 | 1795016849682 | 381 | 56 |
| 2741457721 | 1795016841935 | 1795016849777 | 381 | 56 |
| 2325655088 | 1795016846308 | 1795016856975 | 381 | 56 |
