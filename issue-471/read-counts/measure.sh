#!/bin/bash
# Usage: measure.sh <label>; runs each staff query once against the local backend and prints top-level reads.
S=$(dirname "$0"); cd "$(git rev-parse --show-toplevel)"  # identity.json: {"subject","sessionId","email"} of a staff account on the local backend
ID="$(cat $S/identity.json)"
LOG=$S/logs-$1.jsonl
(timeout 90 pnpm exec convex logs --jsonl --success > $LOG 2>&1 &)
sleep 4
F='"filters":{}'
declare -a CASES=(
 "stats|dashboard:stats|{}"
 "list p1 (25)|dashboard:members|{\"search\":\"\",$F,\"page\":1,\"pageSize\":25}"
 "list p100 (25)|dashboard:members|{\"search\":\"\",$F,\"page\":100,\"pageSize\":25}"
 "list last (25)|dashboard:members|{\"search\":\"\",$F,\"page\":181,\"pageSize\":25}"
 "list name sort p1|dashboard:members|{\"search\":\"\",$F,\"sort\":\"name-asc\",\"page\":1,\"pageSize\":25}"
 "list filter deactivated|dashboard:members|{\"search\":\"\",\"filters\":{\"status\":\"deactivated\"},\"page\":1,\"pageSize\":25}"
 "search picker (6)|dashboard:members|{\"search\":\"Anggota 12\",$F,\"page\":1,\"pageSize\":6}"
)
for case in "${CASES[@]}"; do IFS='|' read -r label fn args <<< "$case"; pnpm exec convex run "$fn" "$args" --identity "$ID" > /dev/null 2>&1 || echo "FAILED $label"; sleep 1.2; done
sleep 3
node -e '
const lines=require("fs").readFileSync(process.argv[1],"utf8").split("\n").filter(l=>l.startsWith("{")).map(l=>JSON.parse(l)).filter(e=>e.kind==="Completion"&&e.componentPath===null&&e.identifier.startsWith("dashboard:"));
const labels=process.argv.slice(2);
lines.forEach((e,i)=>console.log((labels[i]??e.identifier).padEnd(26), String(e.usageStats.databaseReadDocuments).padStart(6), "docs", (e.executionTime*1000).toFixed(0).padStart(5),"ms", e.cachedResult?"(cached)":""));' $LOG "${CASES[@]%%|*}"
