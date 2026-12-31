# Run shipsong on your computer

## What this is

Clime wrote this guide from the files in cartooli/shipsong at commit ca697b6d486f.
Ran from a fresh copy: 2026-12-31 on Linux with Node 22.

## Before you start

- Node.js 22.x. Check with `node -v`. (from package.json#engines.node)
- npm. Check with `npm --version`.

Run the commands from the project folder. On Windows, use `.clime\run.cmd` in place of `sh .clime/run.sh`.
`sh .clime/run.sh doctor` does the install, start and page check in one go.

## Steps

### 1. Install the packages

- **Run this:** `sh .clime/run.sh setup`
- **By hand:** `npm ci`
- **What it does:** Installs exactly the packages the lockfile lists.
- **You'll know it worked when:** The command ends without an error.
- **From:** package-lock.json

### 2. Start the app

- **Run this:** `sh .clime/run.sh start`
- **By hand:** `npm run start`
- **What it does:** Starts the app on your own computer.
- **You'll know it worked when:** The app answers at http://127.0.0.1:3000/.
- **From:** package.json#scripts.start

### 3. Check that the page loads

- **Run this:** `sh .clime/run.sh health` in a second terminal.
- **What it does:** Asks the running app for its first page.
- **You'll know it worked when:** The page answers with status 200.
- **From:** package.json#scripts.start

### 4. Run the tests

- **Run this:** `sh .clime/run.sh test`
- **By hand:** `npm run test`
- **What it does:** Runs the project's own test script.
- **You'll know it worked when:** The command ends without an error.
- **From:** package.json#scripts.test

## Settings you need

None listed in `.env.example`.

## If something goes wrong

- **A package or file the project needs could not be found.** Run clime setup again. If it still fails, ask the project owner to list the package in package.json.
- **A browser the project needs is not installed.** Install Google Chrome, or the browser named in the local log, and retry.
- **The local port is busy.** Close the other app using that port and retry.
- **Anything else:** open the log file the message names, in `.clime/logs/`.
