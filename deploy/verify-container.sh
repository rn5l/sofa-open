#!/usr/bin/env bash
set -euo pipefail

IMAGE="${1:?Usage: verify-container.sh <image> [expected_sha]}"
EXPECTED_SHA="${2:-dev}"
PORT="${VERIFY_PORT:-18080}"
BASE_URL="http://127.0.0.1:${PORT}"

CONTAINER_ID=""
TMP_DIR="$(mktemp -d)"

cleanup() {
  if [[ -n "${CONTAINER_ID}" ]]; then
    docker rm -f "${CONTAINER_ID}" >/dev/null 2>&1 || true
  fi
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

CONTAINER_ID="$(docker run --rm -d --read-only --tmpfs /tmp -p "127.0.0.1:${PORT}:8080" "${IMAGE}")"

ready=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 2 "${BASE_URL}/version.json" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 0.5
done

if [[ "${ready}" -ne 1 ]]; then
  echo "Container did not become ready on ${BASE_URL}/version.json" >&2
  docker logs "${CONTAINER_ID}" >&2 || true
  exit 1
fi

check_header_contains() {
  local headers_file="$1"
  local header_name="$2"
  local expected="$3"
  local label="$4"
  local value value_lc expected_lc
  value="$(awk -v h="${header_name}:" 'tolower($1)==tolower(h){sub(/^[^:]+:[[:space:]]*/,""); sub(/\r$/,""); print; exit}' "${headers_file}")"
  value_lc="$(printf '%s' "${value}" | tr '[:upper:]' '[:lower:]')"
  expected_lc="$(printf '%s' "${expected}" | tr '[:upper:]' '[:lower:]')"
  if [[ "${value_lc}" != *"${expected_lc}"* ]]; then
    echo "FAIL [${label}]: expected header '${header_name}' to contain '${expected}', got '${value}'" >&2
    exit 1
  fi
}

check_header_not_contains() {
  local headers_file="$1"
  local header_name="$2"
  local forbidden="$3"
  local label="$4"
  local value value_lc forbidden_lc
  value="$(awk -v h="${header_name}:" 'tolower($1)==tolower(h){sub(/^[^:]+:[[:space:]]*/,""); sub(/\r$/,""); print; exit}' "${headers_file}")"
  value_lc="$(printf '%s' "${value}" | tr '[:upper:]' '[:lower:]')"
  forbidden_lc="$(printf '%s' "${forbidden}" | tr '[:upper:]' '[:lower:]')"
  if [[ "${value_lc}" == *"${forbidden_lc}"* ]]; then
    echo "FAIL [${label}]: header '${header_name}' must not contain '${forbidden}', got '${value}'" >&2
    exit 1
  fi
}

assert_200() {
  local path="$1"
  local expected_mime="$2"
  local expected_cc="$3"
  local headers="${TMP_DIR}/headers.txt"
  local body="${TMP_DIR}/body.bin"
  local status

  status="$(curl -sS -D "${headers}" -o "${body}" -w '%{http_code}' "${BASE_URL}${path}")"
  if [[ "${status}" != "200" ]]; then
    echo "FAIL [${path}]: expected HTTP 200, got ${status}" >&2
    exit 1
  fi
  check_header_contains "${headers}" "Content-Type" "${expected_mime}" "${path}"
  check_header_contains "${headers}" "Cache-Control" "${expected_cc}" "${path}"
  check_header_contains "${headers}" "X-Frame-Options" "SAMEORIGIN" "${path}"
  check_header_not_contains "${headers}" "X-Frame-Options" "DENY" "${path}"
  check_header_contains "${headers}" "X-Content-Type-Options" "nosniff" "${path}"
  echo "OK 200 ${path} (${expected_mime}, ${expected_cc})"
}

assert_404() {
  local method="$1"
  local path="$2"
  local status
  status="$(curl -sS -X "${method}" -o /dev/null -w '%{http_code}' "${BASE_URL}${path}")"
  if [[ "${status}" != "404" ]]; then
    echo "FAIL [${method} ${path}]: expected HTTP 404, got ${status}" >&2
    exit 1
  fi
  echo "OK 404 ${method} ${path}"
}

assert_200 "/" "text/html" "no-cache"
assert_200 "/index.html" "text/html" "no-cache"
assert_200 "/play.html" "text/html" "no-cache"
assert_200 "/start.html" "text/html" "no-cache"
assert_200 "/receiver.js" "javascript" "no-cache"
assert_200 "/golf-cast.js" "javascript" "no-cache"
assert_200 "/version.json" "application/json" "no-store"

if docker exec "${CONTAINER_ID}" test -f /app/public/controller/index.html >/dev/null 2>&1; then
  assert_200 "/controller/" "text/html" "no-cache"
fi

node -e '
const assert = require("node:assert/strict");
async function run() {
  const url = `ws://127.0.0.1:${process.env.VERIFY_PORT || 18080}/ws`;
  const host = new WebSocket(url);
  const ctrl = new WebSocket(url);
  const nextMsg = ws => new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error("WS timeout")), 5000);
    ws.addEventListener("message", ev => { clearTimeout(t); res(JSON.parse(ev.data)); }, { once: true });
  });
  await Promise.all([
    new Promise(r => host.addEventListener("open", r, { once: true })),
    new Promise(r => ctrl.addEventListener("open", r, { once: true })),
  ]);
  const createdP = nextMsg(host);
  host.send(JSON.stringify({ type: "createRoom" }));
  const created = await createdP;
  assert.equal(created.type, "roomCreated");
  assert.match(created.code, /^\d{4}$/);
  assert.match(created.qrSvg, /<svg/);

  const joinedP = nextMsg(ctrl);
  const peerJoinedP = nextMsg(host);
  ctrl.send(JSON.stringify({ type: "join", code: created.code }));
  const [joined, peerJoined] = await Promise.all([joinedP, peerJoinedP]);
  assert.equal(joined.type, "joined");
  assert.equal(peerJoined.type, "peerJoined");

  const fwdP = nextMsg(host);
  ctrl.send(JSON.stringify({ type: "message", payload: { golfGame: "resume", revision: 1 } }));
  const fwd = await fwdP;
  assert.equal(fwd.type, "message");
  assert.equal(fwd.payload.golfGame, "resume");

  const repP = nextMsg(ctrl);
  host.send(JSON.stringify({ type: "reply", senderId: fwd.senderId, payload: { golfGame: 1, type: "idle" } }));
  const rep = await repP;
  assert.equal(rep.type, "message");
  assert.equal(rep.payload.type, "idle");

  ctrl.close();
  host.close();
  console.log(`OK /ws relay (room=${created.code})`);
}
run().catch(err => { console.error(err); process.exit(1); });
'

actual_sha="$(curl -fsS "${BASE_URL}/version.json" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); console.log(data.sha || "");')"
if [[ "${actual_sha}" != "${EXPECTED_SHA}" ]]; then
  echo "FAIL [/version.json]: expected sha '${EXPECTED_SHA}', got '${actual_sha}'" >&2
  exit 1
fi
echo "OK /version.json sha=${actual_sha}"

curl -fsS "${BASE_URL}/play.html" -o "${TMP_DIR}/play.html"
asset_paths="$(grep -oE 'assets/[^"'\'' )>]+' "${TMP_DIR}/play.html" | sort -u)"
if [[ -z "${asset_paths}" ]]; then
  echo "FAIL [/play.html]: no hashed assets found" >&2
  exit 1
fi

while IFS= read -r asset; do
  [[ -z "${asset}" ]] && continue
  if [[ "${asset}" == *.js ]]; then
    assert_200 "/${asset}" "javascript" "immutable"
  elif [[ "${asset}" == *.css ]]; then
    assert_200 "/${asset}" "text/css" "immutable"
  fi
done <<< "${asset_paths}"

assert_200 "/assets/trees/PineTree_1.glb" "model/gltf-binary" "no-cache"
assert_200 "/assets/characters/Casual.glb" "model/gltf-binary" "no-cache"

assert_404 "GET" "/course-editor.html"
assert_404 "GET" "/avatar-editor.html"
assert_404 "GET" "/assets/reference/course_satelite.png"
assert_404 "POST" "/__dev/save-course"
assert_404 "POST" "/__dev/save-avatar"

echo "Container verification passed for ${IMAGE} (sha=${EXPECTED_SHA})."
