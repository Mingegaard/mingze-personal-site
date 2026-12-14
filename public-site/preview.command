#!/bin/zsh
# Double-click in Finder to open the full preview, including the local APIs.
set -eu
cd "${0:A:h}"
url=http://localhost:4210

preview_running() {
  curl --noproxy '*' --silent --fail --max-time 2 \
    -H 'Sec-Fetch-Site: same-origin' "$url/api/personal-speech/status" |
    grep -q '"configured":'
}

show_preview() {
  print -r -- "$url/#chat"
  if [[ ${1:-} != --no-open ]]; then open "$url/#chat"; fi
}

if preview_running; then
  show_preview "$@"
  exit 0
fi

# A Finder shell may not have loaded nvm or Homebrew.
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
for candidate in node "${NVM_DIR:-$HOME/.nvm}"/versions/node/v*/bin/node(NnOn); do
  if "$candidate" -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)' 2>/dev/null; then
    print 'Keep this window open while using the local preview. Press Control-C to stop.'
    (
      for attempt in {1..60}; do
        sleep 0.5
        if preview_running; then show_preview "$@"; break; fi
      done
    ) &
    exec "$candidate" scripts/local-preview.mjs
  fi
done
print -u2 'Install Node.js 24 to run this preview.'
exit 1
