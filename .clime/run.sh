#!/bin/sh
set -eu
fail() {
  printf '%s\n' "What happened: $1" "Next step: $2" >&2
  exit 20
}
case "$(uname -s)/$(uname -m)" in
  Linux/x86_64) target=linux-amd64; expected=f4839369acfe69ccfc06b71627bb49028691d17ce4e3926a623af584e6a1e782 ;;
  Linux/aarch64|Linux/arm64) target=linux-arm64; expected=8df94f3401bccd86b420dca9509e2feea1179b04a816affd307e54f346d09662 ;;
  Darwin/x86_64) target=darwin-amd64; expected=eb4214eaef273540480df8bd957776d136720e175d8298e179d6eeafe2fe4a29 ;;
  Darwin/arm64) target=darwin-arm64; expected=bf42f66b2f2364ffdf8dcfa7fc380f13fe523e497b889f8a2c7cb46cc6ad1996 ;;
  *) fail "Clime has no runner for this computer." "Follow .clime/GUIDE.md instead." ;;
esac
CDPATH=''
cd "$(dirname "$0")/.." || fail "The project folder is missing." "Open a fresh copy of the project."
work=$(mktemp -d) || fail "No temporary folder is available." "Check your free space and try again."
trap 'rm -rf -- "$work"' EXIT
trap 'exit 130' HUP INT TERM
file="$work/clime"
curl -q --proto '=https' --fail --silent --max-time 90 --output "$file" "https://clime-two.vercel.app/dl/clime/0.2.0/clime-$target" ||
  fail "Clime could not download the runner." "Check your connection and try this command again."
if command -v sha256sum >/dev/null 2>&1; then
  result=$(sha256sum < "$file") || result=''
elif command -v shasum >/dev/null 2>&1; then
  result=$(shasum -a 256 < "$file") || result=''
else
  fail "The download needs a checksum tool." "Install shasum or sha256sum and retry."
fi
[ "${result%% *}" = "$expected" ] ||
  fail "The download did not match the guide. Nothing ran." "Ask the project owner for a fresh guide."
chmod 700 "$file" || fail "The runner cannot start here." "Use a writable temporary folder."
"$file" "$@"
