<p align="center">
  <img src="docs/banner.svg" alt="FiveM Portal Push" width="100%">
</p>

<p align="center">
  <a href="../../releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/TGIANN/fivem-portal-push?style=flat-square&color=36ff9f&labelColor=111"></a>
  <a href="../../releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/TGIANN/fivem-portal-push/total?style=flat-square&color=36ff9f&labelColor=111"></a>
  <img alt="Windows" src="https://img.shields.io/badge/platform-Windows-36ff9f?style=flat-square&labelColor=111">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-36ff9f?style=flat-square&labelColor=111">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT%20%2B%20Commons%20Clause-36ff9f?style=flat-square&labelColor=111"></a>
</p>

<p align="center">
  <b>Ship a FiveM script update to the Cfx.re Portal with one button, or let your AI assistant do it.</b><br>
  Version bump, zip, upload, open source copy, update post on your site and Discord, git commit and push.<br>
  Plus bulk downloads, whole-folder Asset Escrow and automatic server updates.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="#ai-tools-mcp">AI tools (MCP)</a> ·
  <a href="#how-a-push-works">How a push works</a> ·
  <a href="#batch-push">Batch push</a> ·
  <a href="#your-data">Your data</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <img src="docs/push.gif" alt="A push running: version bump, zip, upload, portal processing, open source copy, update post and GitHub, each step ticking off" width="100%">
</p>

> [!NOTE]
> **This project was built with AI.** The code, the design, this README and the diagrams were written by Claude (Anthropic's AI model) inside [Claude Code](https://claude.com/claude-code), driven step by step by a human maintainer who set the requirements, tested every build against the real Cfx.re Portal and reported back what broke. Treat it like any other community tool: read the code before you trust it with your account.

> [!WARNING]
> Cfx.re does not offer a public API for the Portal. This app talks to the same endpoints the portal website uses, so a change on their side can break it at any time. It is not affiliated with or endorsed by Cfx.re, Rockstar Games or Tebex.

## Why

Shipping an update to a paid FiveM resource used to look like this: open `fxmanifest.lua` and guess the next version, check what is already on the portal, zip the folder by hand (without `.git`, `node_modules` and the files you forgot about), delete an old version because the portal only keeps five, upload, wait, write a changelog from memory, post the update on your site and Discord, then remember to commit. FiveM Portal Push does all of that from one screen, and with the [MCP server](#ai-tools-mcp) switched on, Claude Code or any other MCP client can do it for you from a chat.

## Features

The bar on the left has four pages: **Push** uploads one script at a time, **Escrow** runs a whole server folder through Asset Escrow, **Download** gets many assets from your account at once, and **Server** keeps the scripts in your server folders up to date.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshot-main.png" alt="Push page with a script selected"><br>
      <b>Push</b><br>
      <sub>Every script in your folders, the versions already on the portal, the changelog from git and one Push button.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/downloads.gif" alt="Download page ticking updated assets, downloading them and asking about folders already there"><br>
      <b>Download</b><br>
      <sub>Tick any number of assets granted to you or made by you and download their newest versions in one go, unpacked if you like.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/encrypt.gif" alt="Escrow page running a folder through the portal's encryption"><br>
      <b>Escrow</b><br>
      <sub>Zip a folder of open scripts, let the portal encrypt it and put the result in the folder your server runs.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/servers.gif" alt="Server page updating every outdated script at once"><br>
      <b>Server</b><br>
      <sub>See which scripts in your server are outdated and update one, all, or every hour on its own.</sub>
    </td>
  </tr>
</table>

### Push and release

- **Every script in one list.** Point it at your `resources` folders; every folder with an `fxmanifest.lua` shows up, with scripts that have uncommitted changes on top. Search, filter and sort by name, version or last push.
- **Knows what is live.** Shows the versions already on the portal next to the one in `fxmanifest.lua` and suggests the next version, so you never upload the same number twice.
- **Replace a version.** Fixed something right after a push? Turn on **Replace** to delete that portal version and upload the folder again under the same number.
- **Beta releases.** A version ending in `-b1`, `-b2`, `-beta1` or `-rc1` is uploaded as a release candidate.
- **Handles the 5 version limit.** When the asset already has five versions, the oldest one is removed before the upload. The list shows which one beforehand.
- **Changelog from git.** Prefilled with the files that changed since your last push, inside a code block so the portal's Markdown keeps one file per line:
  ```
  modified:   client/main.lua
  modified:   fxmanifest.lua
  +new:       client/integrations/
  -deleted:   server/old.lua
  modified:   ui/build (delete the 'ui/build' folder before updating the 'ui/build' folder)
  ```
  Which folders count as one line (`ui/build`, `web/app` and so on) is set in Settings, Build folders.
- **Remembers the portal asset.** Pick the matching portal asset once (exact name matches are linked automatically) and it is selected for you next time. A script with no asset yet gets one from **New asset**: the next push creates it.
- **Cancel a push.** Until the upload is finished you can stop it. The unfinished upload is removed from the portal and `fxmanifest.lua` gets its old version back.
- **Push history.** Each script lists its last 50 pushes from this PC, with the result, size and duration.

### What goes in the zip

- **Zip rules you can see.** Browse the resource as a tree and untick whatever should stay out of the zip. Rules are saved in a `.portalignore` file inside the resource, so they travel with git to every PC. See [Zip rules](#zip-rules).
- **Checks before the upload.** Every text file going into the zip is scanned for Discord webhooks and bot tokens, Steam, Cfx, GitHub, AWS, Google, AI and Stripe keys, private keys and database passwords. A sure match blocks the push until you remove the value, exclude the file or allow that one finding. Values are masked on screen and never logged. `fxmanifest.lua` is compared with the zip too, so a missing file, a wrong upper or lower case or a file your zip rules drop shows as a warning.
- **More than one folder in a zip.** Add other resources (a shared library, a bridge) or loose files like install notes to the same upload. See [Extra content](#extra-content).

<p align="center">
  <img src="docs/screenshot-zip.png" alt="Zip contents tree with excluded files" width="80%">
</p>

### After the upload

- **Open source copy.** Sell the same script open source too: link a second portal asset and every push uploads an unencrypted copy of the same version to it after the escrow one is live. See [Open source copy](#open-source-copy).
- **Update post.** Post the update notes, changed files, Tebex package, a role tag and images to your own site and/or Discord (webhook or bot). The package and role are saved for each script. See [Update post](#update-post).
- **GitHub.** Commits only that resource folder as `<name> <version>`, with the changelog as the commit body, and pushes the current branch. Before anything is uploaded it fetches and stops if the branch is behind its remote, so the portal never gets older code than GitHub. A GitHub Action can turn those commits into releases.

<p align="center">
  <img src="docs/screenshot-update.png" alt="Update post section with package, role tag and notes" width="80%">
</p>

### Automation

- **AI tools (MCP).** A local MCP server lets Claude Code and other AI tools list your scripts, link assets, plan and run pushes, post updates and upgrade versions for GTA V Enhanced, with the same defaults and checks as the Push page. See [AI tools (MCP)](#ai-tools-mcp).
- **Batch push.** Push a list of scripts from the command line with the Push page defaults. See [Batch push](#batch-push).
- **Settings Sync.** Sign in with GitHub and every PC you use gets the same settings, kept in a secret gist on your own account. Keys and tokens stay on each PC. See [Settings Sync](#settings-sync).
- **Updates itself.** The installed app finds new releases on GitHub, shows the notes and installs them. The portable exe links to the download page.
- **Log in with the browser you already use.** No passwords and no copied cookies. See [Logging in](#logging-in).
- **Clear errors.** Every step shows its own status, and everything goes to a log file you can open from the app.

## Install

1. Download the latest **`FiveM-Portal-Push-Setup-x.y.z.exe`** (installer) or **`FiveM-Portal-Push-x.y.z-portable.exe`** from [Releases](../../releases).
2. Download **`FiveM-Portal-Push-Connector-x.y.z.zip`** from the same release and extract it.
3. Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and pick the extracted folder. The installed app also ships the extension; `...` → **Open browser extension folder** shows where.
4. Start the app, click **Log in with browser**, then add your script folder with the folder button above the script list.

The app opens the login page in your **default** browser, so install the extension there. Chromium browsers (Chrome, Edge, Brave, Opera) are supported.

Tip: pass a resource folder to open it straight away, for example from a shortcut or an Explorer script:

```
"FiveM Portal Push.exe" "C:\server\resources\[scripts]\my-script"
```

## AI tools (MCP)

<p align="center">
  <img src="docs/screenshot-mcp.png" alt="Settings, AI tools (MCP): the server switch, its port and the Copy Claude Code command button" width="80%">
</p>

Instead of clicking through every script, tell your AI assistant what to ship: *"push tgiann-hud and its assets with the note 'Enhanced support', then check both are live"*. The app runs a [Model Context Protocol](https://modelcontextprotocol.io) server that Claude Code and other MCP clients with Streamable HTTP support can use while the app is open.

**Set it up**

1. Open **Settings**, **AI tools (MCP)** and switch on **MCP server**. It listens on `http://127.0.0.1:47823/mcp`; change the port there if another program uses it.
2. Press **Copy Claude Code command** and paste it in a terminal. It looks like this, with your own token:
   ```
   claude mcp add --transport http --scope user portal-push http://127.0.0.1:47823/mcp --header "Authorization: Bearer <token>"
   ```
3. Other clients take the same URL and header. In a project's `.mcp.json`, for example:
   ```json
   {
     "mcpServers": {
       "portal-push": {
         "type": "http",
         "url": "http://127.0.0.1:47823/mcp",
         "headers": { "Authorization": "Bearer <token>" }
       }
     }
   }
   ```

**Tools**

| Tool | What it does |
| --- | --- |
| `list_scripts` | Every script in your folders: manifest version, git state, linked portal asset, open source asset, Tebex package, role and last push. |
| `script_details` | One script: its links, the checks the app runs before upload, the last pushes and the plan a push would start with. |
| `find_portal_assets` | Your portal assets whose name contains a text. |
| `portal_asset` | One asset with its versions: state, beta, the games it has downloads for (`gta5`, `gta5enhanced`), whether it can be upgraded for Enhanced, and why the portal refused a version. |
| `tebex_packages` | The packages of the Tebex store set in Settings. |
| `link_script` | Saves the portal asset, open source asset, Tebex package or role of a script, as picking them in the app does. |
| `plan_push` | What a push would do, without uploading anything: asset, version, changelog, open source copy, update post, git, and the problems that would stop it. |
| `push_script` | Starts a push and returns a job at once. |
| `push_status` | The steps of a push job, and its result or error. |
| `cancel_push` | Stops the running push before its upload finishes. |
| `push_open_source_copy` | Uploads only the open source copy, to retry a failed one. |
| `post_update` | Posts the update note of a version that is already live. |
| `upgrade_for_enhanced` | Asks the portal to convert a version for FiveM on GTA V Enhanced, as the portal's Upgrade button does. |

A push from a tool starts exactly as the Push page would: the next version, the changed files as the changelog, the open source copy when one is linked, the update post targets switched on in Settings when notes are given, and the script's GitHub setting. Every option can be overridden. `plan_push` stops before the upload on the mistakes the portal would refuse later, such as a version that is already there or an open source asset whose only version has the same number, and warns about the rest, such as update notes with every target switched off. A job whose version went live but whose open source copy, update post or git step failed reports `live with problems`, so nothing is pushed twice.

**Security**

- The server is off until you switch it on, and listens on `127.0.0.1` only: other PCs can not reach it.
- Every request needs the token from the copied command. It is made on this PC, stored encrypted with Windows DPAPI next to your other secrets, and never shown in the window. **New token** makes another one and the old one stops working.
- Requests from a web page are refused (any request with an `Origin` header, and any host name other than `127.0.0.1` or `localhost`), so a site you open can not drive the app.
- A tool can only push folders inside the script folders you added to the app, and only one upload runs at a time, shared with the window.
- A push reaches your customers and your Discord. Your AI client asks before it runs a tool, unless you allowed it to run them freely.

## How a push works

<p align="center">
  <img src="docs/flow.svg" alt="Push pipeline: pick a script, bump version, zip, free a slot, upload, update post, GitHub" width="100%">
</p>

1. **Pick a script** from the script list on the **Push** page. The linked portal asset and its current versions load on the right.
2. **Choose the version.** Patch, minor, major and beta buttons are calculated from the higher of the local and the portal version, or type your own.
3. **Check the changelog**, the zip contents, the update post and the GitHub switch, then press **Push**.
4. The app writes the version into `fxmanifest.lua`, zips the folder (the zip root is the resource name, as the portal expects, plus any extra content), frees a version slot if needed, uploads the zip in 2 MB chunks and waits until the portal marks the version as active. If the portal refuses the version, the error says why.
5. If an open source asset is linked, it uploads the [open source copy](#open-source-copy).
6. If an update post target is on, it sends the update notes to your API and/or Discord.
7. If the GitHub switch is on, it commits only that folder, with the changelog as the commit body, and pushes. (Before step 1 it checks that the branch is not behind its remote.)

The gear button at the bottom of the left bar opens **Settings**: app updates, the build folders for the changelog, which switches start on for every script, what happens to old folders on server updates, the connections for the update API, Discord and Tebex, and the MCP server.

<p align="center">
  <img src="docs/screenshot-settings.png" alt="Settings window with GitHub, update post, API and Discord settings" width="80%">
</p>

The changelog is stored as the changelog of that portal version. The asset description is not touched.

## Logging in

<p align="center">
  <img src="docs/login.svg" alt="Browser login sequence" width="100%">
</p>

The portal signs you in through the Cfx.re forum. Google and Discord sign-in do not work inside embedded app windows, so the app borrows your normal browser for the one step that needs it:

1. The app asks the portal for a login link inside its own session.
2. A small browser extension opens that link in your browser, where you are already logged in on the forum.
3. The forum sends a one-time code back to the portal. The extension catches it, closes the tab and hands the code to the app.
4. The app finishes the login itself and keeps its own portal session.

Your browser's cookies are never read or copied, and your browser stays logged in. A fallback "Log in inside the app" window is in the `...` menu.

## Zip rules

The tree in **Zip contents → Browse files** writes to `<resource>/.portalignore`. You can also edit it by hand; it uses gitignore-like patterns:

```gitignore
# folders
docs/
ui/src/

# any file with this extension, in any folder
*.psd

# one exact file
client/test.lua

# only the escrow upload leaves it out: the open source copy keeps it
escrow: docs/

# only the open source copy leaves it out: the escrow upload keeps it
open: dev/
```

A rule is for both zips unless it starts with `escrow:` or `open:`. **Zip contents** picks this when you add a rule (**Both**, **Escrow**, **Open source**), for this script or for all scripts, and a script with an open source copy can show either zip there. The secret check reads the files of both zips.

Always skipped: `.git`, `.github`, `.vscode`, `.idea`, `.claude`, `CLAUDE.md`, `node_modules`, `*.zip`, `.gitignore`, `.portalignore`, `.portalbundle`, and files that usually hold passwords or keys: `server.cfg`, `.env*`, `.ssh`, `.git-credentials`, `.npmrc`, `id_rsa*`, `*.key`, `*.pem`, `*.pfx`. Files that are not zipped are left out of the changelog too.

## Extra content

**Extra content → Add folder / Add file** puts more than the script folder in the zip. The list is saved to `<resource>/.portalbundle`, one entry per line, relative to the resource. Add `-> name` to give an entry another name or path inside the zip:

```text
# another resource, zipped with its own .portalignore
../my-lib

# a loose file at the zip root, renamed
../../docs/INSTALL.md -> README.md
```

The zip then holds `my-script/`, `my-lib/` and `README.md`. Sources must sit inside the script's git repo or one of your script folders (never your home folder itself) and can not be secret files like `server.cfg`, `.env` or `.git`, so a `.portalbundle` that came with someone else's resource can not pull in files from elsewhere on your PC. The version is written only to the script's own `fxmanifest.lua`, and the GitHub step commits only the script folder.

## Legacy and Enhanced

The portal has one download button for FiveM Legacy and one for GTA V Enhanced. From one folder with both `stream` and `stream_enhanced` it splits only the models it encrypts (`.ydr`, `.yft`, `.ydd`): other files, such as `.ytd` and `.ytyp`, land in both downloads.

**GTA V Enhanced → Pack Enhanced separately** gives each button its own files. It is on by default for a script with a `stream_enhanced` folder, and every script has its own switch. The upload is still one zip and one version, with two copies of the script in it:

| In the zip | `games` in its manifest | Files |
|---|---|---|
| `my-script/` | `gta5` | everything but `stream_enhanced` |
| `[enhanced]/my-script/` | `gta5enhanced` | everything but `stream`; `'stream/...'` paths in the manifest become `'stream_enhanced/...'` |

The portal puts each copy only in its own game's download. The folder on disk is not changed. A script whose manifest names only `gta5enhanced` is uploaded as it is. The open source copy is split the same way; extra content outside the script folder keeps its own manifests and goes where those say. Without a `stream_enhanced` folder both copies hold the same files, and the portal no longer converts the script for Enhanced by itself.

## Open source copy

The **Open source copy** section on a script links a second portal asset that gets an open source copy of every version you push. Pick one of your assets there, or press **New asset**: the app asks for the name (it suggests `<escrow asset> Open Source`) and creates the asset on the portal with the next push. Nothing is created before you push. A new asset is linked as soon as the portal makes it, so a failed push never makes a second one.

After the escrow version is live, the push:

1. Zips the same files as the escrow upload, with the same zip rules and extra content. Only the script's own `fxmanifest.lua` is different inside the zip: its `escrow_ignore` entries are replaced by one that covers every Lua file. The `fxmanifest.lua` on disk is not touched.
   ```lua
   -- Open source copy: no Lua file is encrypted
   escrow_ignore {
       '*.lua',
       '**/*.lua',
   }
   ```
   Asset Escrow encrypts Lua and models (`.yft`, `.ydd`, `.ydr`); the models stay encrypted in the copy. Extra content folders keep their own manifests.
2. Uploads it to the open source asset under the same version number and changelog, freeing a slot the same way, and waits for the portal.

A failed open source copy does not undo the escrow version; the update post and the GitHub step still run, and the progress list shows the error. **Push only the copy** uploads just the open source copy of the version in `fxmanifest.lua`, with the changelog of the escrow version of that number: use it to retry a failed copy, or to start the copy for a script whose escrow version is already live. Turn the copy off with **Turn off** in that section.

## Update post

The **Update post** section on a script sends an update note after the portal upload is live. It has two targets, each with its own switch. **Settings** sets which ones start switched on.

- **Update API:** your own site. Set the URL and key in Settings; see [docs/update-api.md](docs/update-api.md). If your site posts the Discord announcement itself, turn on **Site posts the Discord announcement**: the roles then come from your site and the app skips its own Discord post.
- **Discord:** a webhook, or a bot token with a channel ID. A bot also lists the server roles you can tag. With a webhook you paste the role ID. `@here` and `@everyone` can be tagged only after you allow them in Settings, Update post.

The post contains the update notes you write, the changed files from the changelog, the Tebex package (picked from your store with the Tebex public key, matched by name the first time), the role to tag and up to 10 images. The Discord message is two embeds: the notes with the package name and version, and the changed files as a `diff` block. If the API answers with a page URL, the Discord title links to it.

A failed post does not undo the upload. The progress list shows the error and a **Post update again** button.

### Update API

Any site can take the updates: it needs three small endpoints (a connection test, create an update, add an image) behind a Bearer key. The requests, every field, the answers the app expects and example servers are in **[docs/update-api.md](docs/update-api.md)**.

## Batch push

To push many scripts at once without a window, close the app and run it with a job file:

```
"FiveM Portal Push.exe" --batch jobs.json
```

```json
[
  { "script": "C:/server/resources/my-script-assets", "create": true },
  { "script": "C:/server/resources/my-script", "notes": "- New props.", "needs": "my-script-assets" }
]
```

Each script is pushed with the same plan the Push page and the MCP `push_script` tool start with: the next patch version (or the manifest version when it is newer than the portal's), the changed files as the changelog, the open source copy when one is linked, the update post from Settings when the job has `notes`, and the script's git commit and push setting. `create` makes the portal asset when the script has none, `needs` skips a script when the job it depends on failed, and `openOnly` uploads only the open source copy. The app logs in the way it does on start, and writes one result line per script to `jobs.json.results.jsonl`.

## Download assets

<p align="center">
  <img src="docs/screenshot-downloads.png" alt="Download assets page with granted assets, some of them unpacked" width="100%">
</p>

The **Download** page in the left bar has two lists: **Granted to me** (assets you bought or were given) and **Created by me** (your own uploads). Pick the folder they go to once, tick the assets and press **Download**.

- Each row shows the version a download fetches, when the asset was last updated and, for granted assets, when you received it. Sort by last updated, date received or name. The portal leaves version numbers out of the granted list, so a granted asset shows its version once it is downloaded.
- Each asset downloads its newest active version, the same one the portal website gives you: the newest non-beta, or the newest beta when there is nothing else. Assets that are disabled or have no active version can not be ticked.
- Granted assets that changed since your last download carry an **Updated** tag, and **Select updated** ticks all of them.
- Downloads run one after another. Each one is saved as `<asset name>-<version>.zip`. A file that is already there is never overwritten: the new zip gets a ` (2)` suffix, as does the second of two assets with the same name in one batch. A cancelled or failed download leaves no half file behind.
- With **Unzip into folders** on, every zip is unpacked into the download folder under the folder names inside it, and then deleted. Folders with free names go in at once. When a name is already taken, nothing there is touched until the batch ends: one list then shows every taken name, and you pick **Skip** or **Replace** for each, or **Skip all** / **Replace all**. A folder the same asset unpacked before starts on Replace, anything else on Skip, and closing the list skips them all. Replace moves the old folder aside, puts the new one in and then deletes the old one; if the old folder is in use (a running server), it stays and that asset shows an error. An asset whose folders were all skipped is marked as skipped. The app remembers which asset unpacked what in a `.portal-push-unzipped.json` file in that folder. Zips that would unpack to more than 8 GB or 200,000 files are refused.

Every active version of a linked asset on the **Push** page also has its own download button, and **Download latest** saves the newest one. You get the encrypted zip the portal serves.

## Server escrow

<p align="center">
  <img src="docs/screenshot-encrypt.png" alt="Server escrow page with a finished run" width="100%">
</p>

Some servers keep their own scripts open in one folder and run copies encrypted with Cfx.re Asset Escrow from another. The **Escrow** page does that round trip in one click. Add a folder pair and set:

- **Open scripts:** the folder with the open scripts, for example `resources/[our-need-cfx]`. Subfolders such as `[category]` folders are kept.
- **Encrypted scripts go to:** the folder the server runs, for example `resources/[our-cfx]`.
- **Asset:** a portal asset that only holds this folder, with one placeholder version such as `1.0.0`.

The version number is picked for you, and the card shows it before you run. Only the version the pair's last run uploaded to that asset is replaced, under the same number. Any other version is never touched: the first run adds the next major number beside them, for example `2.0.0` next to `1.0.0`, and asks you to confirm first, since the new version can be downloaded by everyone the asset is granted to.

Pressing **Encrypt**:

1. Checks the files for keys and webhooks. Findings are listed but do not stop the run, since the upload only goes to your own asset.
2. Zips the folder with the same zip rules as a script push: the defaults, the rules for all scripts and a `.portalignore` in the source folder. The zip holds the folder itself, as when you zip it by hand, and `node_modules` and the other skipped files never reach the portal.
3. Deletes the version the last run uploaded. If there is none and the asset already has five versions, the run stops instead of deleting one.
4. Uploads the zip under that number and waits (up to 45 minutes) until the portal has encrypted it.
5. Downloads the encrypted zip and unpacks it next to the target folder (the folder around the scripts is dropped), then swaps it in. **Everything in the target folder is replaced**, so a script removed from the source disappears from the target too. If the download or the zip is broken, the target is left as it was. If a running server keeps the target locked, the error says where the unpacked scripts are.

Several folder pairs can be saved, for example one per server. The target can not be the source, sit inside it or hold it, and it can not be a whole drive, your user folder, Desktop, Documents or Downloads. A run can be cancelled until the target folder is being replaced. Cancelled during the upload, the unfinished upload is removed from the portal; cancelled later, the new version stays on the portal and the target is left as it was.

Files the zip rules always skip (`server.cfg`, `.env*`, `*.key`, `*.pem` and the others listed under [Zip rules](#zip-rules)) do not reach the target folder either.

## Server updates

<p align="center">
  <img src="docs/screenshot-servers.png" alt="Server page with outdated scripts and automatic updates on" width="100%">
</p>

The **Server** page keeps the scripts you bought up to date in your server. Add the folder that holds your resources (for example `server-data/resources`); every folder with an `fxmanifest.lua` under it shows up, `[category]` folders included.

- **Matching.** A script is matched to an asset granted to you: first a link you picked by hand, then the asset the app last installed there, then the asset the Download page unpacked there, then the same name (case, spaces and dashes ignored). Your own assets are in the granted list too. Anything else shows under **Not matched**, where **Link** picks the asset by hand. A script matched only by its name could be another seller's script with the same name, so its first update is always by hand; after that the app knows the asset and updates it automatically.
- **Versions.** The installed version comes from `fxmanifest.lua`, the portal version is the one the portal website would give you. After the app has installed a version, it remembers which one, so a script whose `fxmanifest.lua` carries another number than the portal does not show as outdated again. A version that can not be compared shows as **Unknown** and can still be updated by hand.
- **Few portal requests.** A check reads the granted list once, and the versions only of matched assets that changed since the last check, one after another. The Cfx.re firewall blocks apps that ask too much, so nothing else is read.
- **Updating.** **Update** on a row, or **Update all**, downloads the newest version and puts it in place of the old folder, under the same name and in the same `[category]` folder. Other resources in the same zip replace folders of the same name in that server folder only when those folders are escrowed and already tied to the same asset (linked by hand or installed from it before). A library the seller bundled never replaces the server's own copy; it is listed and left out. Nothing is added to `server.cfg`, and no resource is restarted: the server loads the new files on its next restart or `ensure`.
- **Open copies are safe.** A folder without the `.fxap` file of Asset Escrow looks like an open source copy, for example your own script under development. It is never updated automatically and asks before a manual update, since the portal gives the encrypted build.
- **The old folder.** Settings, Server updates decides what happens to it. By default it is moved to `<server folder>.portal-push\backups` beside the server folder, where FXServer does not look, and the newest 3 of each script are kept; turned off, it is deleted. Files that match the patterns you add there (`config.lua`, `data/`) are copied from the old folder over the new version. If a running server keeps the folder locked, the old one stays and the row shows an error.
- **Automatic updates.** With **Update automatically** on, the app checks every 15 minutes to 6 hours while it is open and installs the new versions of escrowed scripts whose asset it already knows. A check waits while a push, escrow run or download is going.

## Your data

| What | Where |
| --- | --- |
| Settings, asset links, rules for all scripts, Tebex package links, folder pairs, the download folder, MCP server switch and port | `%APPDATA%/fivem-portal-push/config.json` |
| API key, Discord bot token and webhook URL, MCP token, GitHub token, encrypted with Windows DPAPI | `%APPDATA%/fivem-portal-push/secrets.json` |
| Settings Sync: the GitHub account and the settings as last synced (the GitHub token is in `secrets.json`) | `%APPDATA%/fivem-portal-push/sync.json` |
| Your settings from before the first sync on this PC | `%APPDATA%/fivem-portal-push/config.before-sync.json` |
| Push history | `%APPDATA%/fivem-portal-push/history.json` |
| Granted assets and their versions from the last server check, what the app installed where | `%APPDATA%/fivem-portal-push/server-updates.json` |
| Backups of replaced script folders, downloads in progress | `<server folder>.portal-push` beside each server folder |
| Log file | `%APPDATA%/fivem-portal-push/logs/portal-push.log` |
| Portal session | the app's own browser profile in the same folder |
| Zip rules for one script | `<resource>/.portalignore` |
| Extra content for one script | `<resource>/.portalbundle` |

Nothing is sent anywhere except to `portal-api.cfx.re`, `portal.cfx.re`, `forum.cfx.re`, your own git remote and, only when you set them up, your update API, `discord.com` and `headless.tebex.io`, and with Settings Sync on, `github.com` and `api.github.com`. During login the app listens on `127.0.0.1:47821` for a few minutes so the extension can hand over the code; with the MCP server switched on it also listens on `127.0.0.1:47823`. The log contains request paths and status codes, never cookie values or tokens.

## Settings Sync

**Settings → Settings Sync → Sign in with GitHub** shows a code and opens GitHub; type the code there and allow the app. The app asks for the `gist` permission only, and keeps your settings in a secret gist on your own account (`fivem-portal-push-settings.json`). Sign in with the same account on another PC and both use the same settings.

- Everything in `config.json` syncs, folders included: asset and open source links, Tebex packages and the Tebex public key, tags, script tags, zip rules for all scripts, update, Discord and server settings. Rules for one script travel in its `.portalignore` with git.
- Saved keys, tokens and webhook URLs never sync, and neither do the update API address (it goes with the API key) and the MCP server switch: set them on each PC. Push history stays on each PC too.
- The app syncs when it starts, a few seconds after you change a setting, every ten minutes, and on **Sync now**; while a push, an encryption or a server update runs it waits. A setting changed on one PC only takes that change; settings changed on both since the last sync keep this PC's value; links for different scripts merge, and so do folder lists, zip rules, tags and encryption jobs, item by item.
- The first sync on a PC keeps what you set up there and takes everything else from GitHub; where both changed the same setting, GitHub's wins. The file from before is kept once as `config.before-sync.json`. With no gist yet, it makes one from this PC's settings. Signing in again with the same account goes on from the last sync.
- Settings from GitHub pass the same checks as the ones you save in the window: a value the app would refuse, such as a whole drive or your home folder as a server folder or encryption target, keeps this PC's value. A setting changed while a sync runs is kept and goes up on the next round.
- A secret gist does not show on your profile or in search, but anyone with its link can open it. **Sign out** stops syncing and forgets the token; the gist stays on GitHub, where you can delete it.

## Development

```bash
npm install
npm run dev          # start the app with hot reload for the UI
npm run typecheck
npm test             # unit tests (vitest): versions, push plans, MCP tools and the HTTP guard
npm run build        # compile main, preload and renderer into out/
npm run dist         # build the installer and portable exe into dist/
npm run icons        # regenerate icons from build/icon.svg
npm run demo         # open the app with made-up scripts and a fake portal
npm run screenshots  # capture docs/screenshot-*.png and the GIF frames from the demo
npm run gifs         # turn the frames into docs/*.gif (needs ffmpeg, or FFMPEG=<path>)
```

Changes in `src/main` or `src/preload` need a restart of `npm run dev`.

```
src/
  main/        Electron main process: portal API, login, zip, git, push pipeline, downloads, folder encryption, server updates
    mcp/       the MCP server: tools, the app backend behind them, the local HTTP endpoint
  preload/     the window.api bridge
  renderer/    React UI (Tailwind v4, Radix, motion)
  shared/      types, version and push plan helpers used by both sides
test/          vitest unit tests
extension/     the browser connector (Manifest V3)
build/         app icon sources
docs/          README images
```

Portal endpoints used (`https://portal-api.cfx.re/v1/`): `auth/discourse`, `me/assets`, `me/asset-grants`, `assets/{id}`, `assets/{id}/re-upload`, `assets/{id}/versions/{vid}/upload-chunk`, `assets/{id}/versions/{vid}/complete-upload`, `DELETE assets/{id}/versions/{vid}`, `assets/{id}/versions/{vid}/upgrade`, and `assets/{id}/versions/{vid}/packs/{pid}/download` / `asset-grants/{gid}/versions/{vid}/packs/{pid}/download`, which answer with a short-lived link to the zip.

Stack: Electron, electron-vite, React 19, TypeScript, Tailwind CSS v4, Radix UI, Font Awesome, yazl, yauzl, the MCP TypeScript SDK, zod, vitest.

## Releasing

The version number and the release notes come from the commit messages, through [release-please](https://github.com/googleapis/release-please):

1. Write commits as [Conventional Commits](https://www.conventionalcommits.org/). `feat:` raises the minor version, `fix:` and `perf:` the patch version, and `feat!:` the major version. Only these three types appear in the notes.
2. Every push to `main` runs the type check and the tests, and opens or updates a release pull request with the next version, `CHANGELOG.md` and `package.json`. Nothing is released yet.
3. Merging that pull request tags the version and publishes the release. The [Release workflow](.github/workflows/release.yml) then type-checks, tests, builds on Windows and attaches the installer, the portable exe and the extension zip.

To force a version, add a `Release-As: 1.4.0` line at the end of a commit message. A beta is still made by hand: publish a release with a tag like `v1.3.0-beta.1`. To rebuild an existing release, run the workflow by hand from the Actions tab and enter its tag.

## License

[MIT with the Commons Clause](LICENSE). You can use FiveM Portal Push for anything, including shipping your own paid scripts, and you can change it and share your changes. You can not sell it, or a version of it, or charge for a service that is mostly this app. Keep the license notice in copies and forks.

## Credits

- The portal endpoints were first mapped by [Tynopia/cfx-portal-upload](https://github.com/Tynopia/cfx-portal-upload) (MIT), a GitHub Action for the same job.
- Built with [Claude Code](https://claude.com/claude-code).
