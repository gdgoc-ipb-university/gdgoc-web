# #787 list timings

Before and after timings for the paged lists, on 8 Dec 2026.

On a local anonymous Convex backend seeded to production's size:
- 6,298 accounts and 2,000 member profiles;
- 417 Tech League teams with 1,052 participants, 556 payment attempts, 569 saves of handed-in work (1,668 files) and 42 withdrawal requests;
- 120 Gogo channels, 40 teachers and 900 linked Discord accounts;
- one member with 150 tasks (60 open, 90 closed), 80 check-ins at 90 gatherings and 30 Tech Support requests;
- one program with 300 participants in 70 teams.

How the calls ran:
- Each call ran through `ConvexHttpClient` as the signed-in owner or that member.
- Before each call, a write to the caller's profile made sure the answer didn't come from the query cache.
- The first call is dropped. The figures are the median of the next 7.
- Server time, documents read and the size returned come from the backend's own function log (`convex logs --success --jsonl`).
- `main` (16a462f) and this stack ran on the same data.

On this backend every call spends about 50 ms on the auth component before it reads anything, so compare the differences rather than the totals.

## main (16a462f)

| List | Function | Server, median | Server, max | Documents read | Read | Returned |
| --- | --- | --- | --- | --- | --- | --- |
| Karya | `leagueSubmissions:staffSubmissions` | 580 ms | 635 ms | 3,787 | 1707 KB | 714.9 KB |
| Pengunduran diri | `leagueWithdrawals:staffList` | 105 ms | 133 ms | 318 | 117 KB | 15.8 KB |
| Pembayaran | `leaguePayments:staffPayments` | 139 ms | 196 ms | 976 | 432 KB | 242 KB |
| Gogo Channel | `gogo:channels` | 61 ms | 72 ms | 123 | 28 KB | 19.4 KB |
| Gogo Pengajar | `gogo:teachers` | 73 ms | 94 ms | 101 | 27 KB | 4.6 KB |
| Tugas (member) | `assignments:list` | 78 ms | 81 ms | 193 | 71 KB | 32.5 KB |
| Riwayat kehadiran | `gatherings:mine` | 64 ms | 120 ms | 103 | 30 KB | 8.4 KB |
| Tech Support requests | `techSupport:mine` | 55 ms | 60 ms | 33 | 13 KB | 10.8 KB |
| Program teams | `cohorts:roster` | 107 ms | 113 ms | 629 | 238 KB | 38.8 KB |

## The #787 stack

First page of 25 unless the row says otherwise.

| List | Function | Server, median | Server, max | Documents read | Read | Returned |
| --- | --- | --- | --- | --- | --- | --- |
| Karya | `leagueSubmissions:staffSubmissions` | 96 ms | 107 ms | 629 | 304 KB | 43.8 KB |
| Karya, last page | `leagueSubmissions:staffSubmissions` | 93 ms | 121 ms | 560 | 273 KB | 29.2 KB |
| Karya, search | `leagueSubmissions:staffSubmissions` | 82 ms | 97 ms | 502 | 247 KB | 17.2 KB |
| Pengunduran diri | `leagueWithdrawals:staffList` | 96 ms | 143 ms | 609 | 281 KB | 9.5 KB |
| Pengunduran diri, search | `leagueWithdrawals:staffList` | 123 ms | 145 ms | 1,721 | 566 KB | 9.5 KB |
| Pembayaran | `leaguePayments:staffPayments` | 91 ms | 116 ms | 976 | 453 KB | 11.6 KB |
| Pembayaran, search | `leaguePayments:staffPayments` | 93 ms | 113 ms | 976 | 453 KB | 11.5 KB |
| Pembayaran CSV (on demand) | `leaguePayments:exportAttempts` | 95 ms | 130 ms | 976 | 453 KB | 242 KB |
| Gogo Channel | `gogo:channels` | 62 ms | 73 ms | 123 | 28 KB | 4.2 KB |
| Gogo Pengajar | `gogo:teachers` | 59 ms | 92 ms | 81 | 21 KB | 3.3 KB |
| Gogo Pengajar, search | `gogo:teachers` | 65 ms | 68 ms | 92 | 23 KB | 0.2 KB |
| Tugas (member), Sedang dibuka | `assignments:mine` | 59 ms | 60 ms | 262 | 94 KB | 7.4 KB |
| Tugas (member), Sudah ditutup | `assignments:mine` | 62 ms | 63 ms | 262 | 94 KB | 7.5 KB |
| Riwayat kehadiran | `gatherings:mine` | 58 ms | 60 ms | 108 | 34 KB | 4.3 KB |
| Tech Support requests | `techSupport:mine` | 54 ms | 56 ms | 33 | 13 KB | 8.3 KB |
| Program teams: roster | `cohorts:roster` | 65 ms | 67 ms | 374 | 149 KB | 4.3 KB |
| Program teams: teamList | `cohorts:teamList` | 79 ms | 91 ms | 459 | 179 KB | 13.9 KB |

## Files

- `devOnly.ts.txt`: the temporary internal mutations that seeded the data, kept as text. It is never committed to `main`.
- `seed.mjs`: calls them with production's counts.
- `time.mjs`: runs each query 8 times as the owner or the member, writing the caller's profile before each call.
- `aggregate.mjs`: joins the runs with the backend's function log.
- `main-agg.json` and `branch-agg.json`: the results.
