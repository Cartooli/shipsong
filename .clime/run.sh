#!/bin/sh
set -eu
fail() {
  printf '%s\n' "What happened: $1" "Next step: $2" >&2
  exit 20
}
case "$(uname -s)/$(uname -m)" in
  Linux/x86_64) target=linux-amd64; expected=4e511612b8b17a335ddbe0b977692aeb409680dd6de90636585a96caa635a412 ;;
  Linux/aarch64|Linux/arm64) target=linux-arm64; expected=b1be8155ef0e1f864e4bb8f3ee0e6541a086b313d4a87878e912134127de8fe0 ;;
  Darwin/x86_64) target=darwin-amd64; expected=c376da28da9c54734d07df8acdac75dc74bb7ac1c858e9c15c832b00e9ef26f8 ;;
  Darwin/arm64) target=darwin-arm64; expected=b583cdb27d11d4ec0ba2dd8dc4fb99b7a66a85b9cdfb40a60ea26c7048d1c00b ;;
  *) fail "Clime has no runner for this computer." "Follow .clime/GUIDE.md instead." ;;
esac
CDPATH=''
cd "$(dirname "$0")/.." || fail "The project folder is missing." "Open a fresh copy of the project."
work=$(mktemp -d) || fail "No temporary folder is available." "Check your free space and try again."
trap 'rm -rf -- "$work"' EXIT
trap 'exit 130' HUP INT TERM
file="$work/clime"
curl -q --proto '=https' --fail --silent --max-time 90 --output "$file" "https://clime-two.vercel.app/dl/clime/0.2.1/clime-$target" ||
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
