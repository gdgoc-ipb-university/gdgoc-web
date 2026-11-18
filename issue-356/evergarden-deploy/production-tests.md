# #356 Evergarden deploy: tests on production and in a trial

18 November 2026, times in UTC. Release's tip during all tests: `527c948` (Merge pull request #355). `convex/` and the lockfile were unchanged since the last push (`3cb5c0a`, Vercel's last successful production deploy), so no test pushed Convex functions.

A probe requested `/` on the site every 0.25 s from 13:35 to 13:40 and logged every answer that was not 200. Each restart cost one request:

```text
13:36:22.909 local 000   migration deploy
13:39:40.937 local 000   forced redeploy
13:39:59.916 local 000   rollback
13:40:02.904 local 000   forward
```

## Migration: first deploy through gdgoc-web-deploy.service

`current` was first linked to the hand-made checkout, so a restart before the first build would still serve. Then `systemctl --user start gdgoc-web-deploy`:

```text
13:36:12 deploying 527c948 Merge pull request #355 from gdgoc-ipb-university/main (live: )
13:36:15 Done in 2s using pnpm v11.22.0
13:36:22 no change in convex/ or the lockfile; functions stay as they are
13:36:25 deployed 527c948 Merge pull request #355 from gdgoc-ipb-university/main as builds/20261118T133612Z-527c9484f678
```

The server's working directory afterwards was `builds/20261118T133612Z-527c9484f678`. `www.gdgocipb.com/`, `/api/auth/get-session` and `league.gdgocipb.com/` answered 200 on the loopback and through the tunnel.

## No-op runs

Timer enabled at 13:36:33. Runs at 13:37, 13:38 and 13:39 finished with status 0 and wrote nothing: `journalctl --user -u gdgoc-web-deploy --since 13:36:30` printed `-- No entries --`.

## Forced redeploy, with a GitHub deployment

`gdgoc-web-deploy deploy` by hand, release's tip although it was live, 13:39:29 to 13:39:43. The timer fired at 13:39:04 and 13:40 and left it alone under the lock. GitHub deployment `7884901968` on `Production`: `in_progress` "Evergarden, 527c948", then `success` "Live on Evergarden", environment URL `https://www.gdgocipb.com`. The token used for this run was removed afterwards; see the pull request.

## Rollback and forward

```text
$ gdgoc-web-deploy rollback
switching from 20261118T133929Z-527c9484f678 to 20261118T133612Z-527c9484f678 (527c948 Merge pull request #355 from gdgoc-ipb-university/main)
live: 527c948 Merge pull request #355 from gdgoc-ipb-university/main (functions stay at 527c948)
check www.gdgocipb.com/ 200
check www.gdgocipb.com/api/auth/get-session 200
check league.gdgocipb.com/ 200
$ gdgoc-web-deploy forward
switching from 20261118T133612Z-527c9484f678 to 20261118T133929Z-527c9484f678 (527c948 Merge pull request #355 from gdgoc-ipb-university/main)
live: 527c948 Merge pull request #355 from gdgoc-ipb-university/main (functions stay at 527c948)
$ gdgoc-web-deploy status
live:      builds/20261118T133929Z-527c9484f678 527c948 Merge pull request #355 from gdgoc-ipb-university/main
release:   527c948 Merge pull request #355 from gdgoc-ipb-university/main
functions: 527c948 Merge pull request #355 from gdgoc-ipb-university/main
recent:
  2026-11-18T13:36:25Z deployed 527c9484f678295251891fe83a01d82d32b17368 20261118T133612Z-527c9484f678
  2026-11-18T13:39:43Z deployed 527c9484f678295251891fe83a01d82d32b17368 20261118T133929Z-527c9484f678
  2026-11-18T13:40:02Z rollback 527c9484f678295251891fe83a01d82d32b17368 20261118T133612Z-527c9484f678
  2026-11-18T13:40:05Z forward 527c9484f678295251891fe83a01d82d32b17368 20261118T133929Z-527c9484f678
```

## Failure paths, in a trial beside production

Before the migration, the same script ran as `arisu` against its own root, a copy of `gdgoc-web.service` on another loopback port, and a copy of `web.env` whose `INCIDENT_WEBHOOK_URL` pointed at a local catch server. The trial was removed afterwards.

- Deploy, forced redeploy with a warm build cache (`Compiled successfully in 576ms`), rollback, forward, and `forward` with no newer build (exit 1, nothing changed).
- `deploy 3cb5c0a`, an older release: no push (convex/ unchanged), then `holding: release's tip 527c948 is not live; the timer resumes when release moves`; the next timer run did nothing.
- A newest build made unable to start: the timer run deployed it, the health check failed after 90 s, the script switched back to `3cb5c0a` and restarted it (200 on both hosts), deleted the failed build, and exited 1. The catch server received one message:

  ```json
  {"content": "Production deploy of `527c948` failed at health check; the site still serves `3cb5c0a`. `journalctl --user -u gdgoc-web-deploy` as arisu on Evergarden.", "allowed_mentions": {"parse": []}}
  ```

  The next timer run skipped `527c948` quietly; `deploy` by hand deployed it and cleared the failure.
- After the fourth build, the oldest was pruned, keeping three.

Not exercised: a real Convex functions push (no `convex/` change to ship).
