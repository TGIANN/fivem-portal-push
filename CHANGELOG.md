# Changelog

All notable changes to FiveM Portal Push. Versions follow [semantic versioning](https://semver.org/); the newest is on top.

## [1.14.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.13.0...v1.14.0) (2026-12-25)


### New Features

* **ui:** warn when Enhanced is packed separately for a script without stream_enhanced ([d90a7f2](https://github.com/TGIANN/fivem-portal-push/commit/d90a7f2947a4a648aa35e62556677f00567f87b2))
* **zip:** a script with a stream_enhanced folder uploads separate Legacy and Enhanced copies, with a switch per script ([da8dcfd](https://github.com/TGIANN/fivem-portal-push/commit/da8dcfd869b065f53a7e08627be28b422100fc3a))


### Bug Fixes

* **zip:** read the games of a manifest past its comments and strings, and keep Enhanced-only scripts out of the Legacy download ([8d86155](https://github.com/TGIANN/fivem-portal-push/commit/8d86155a4cbd744de55d4a714cb5dc5ae1819803))

## [1.13.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.12.0...v1.13.0) (2026-12-21)


### New Features

* **zip:** a rule can be for the escrow upload or the open source copy only; cfx-lua-ls projects build src into the resource ([9949109](https://github.com/TGIANN/fivem-portal-push/commit/9949109af97310b4a7feed377a18e73aba8ea877))
* **zip:** drop .tlua support; cfx-lua-ls checks plain Lua now, so zips hold no typed sources to filter ([e8ae371](https://github.com/TGIANN/fivem-portal-push/commit/e8ae37160ca74ab179fa9df031ab1783b6e0e132))


### Bug Fixes

* a leftover .tlua never ships; the first open source copy is scanned for secrets before it uploads ([03bdb5a](https://github.com/TGIANN/fivem-portal-push/commit/03bdb5ad3c7b7d506b016abc08315755d946560c))

## [1.12.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.11.0...v1.12.0) (2026-12-14)


### New Features

* .tlua sources stay out of the zip wherever their built .lua is encrypted; a .tlua with no built .lua stops the push ([715aa1b](https://github.com/TGIANN/fivem-portal-push/commit/715aa1b48224f4921c62e8d722ee8b014ffbad34))
* Settings Sync - sign in with GitHub and every PC uses the same settings, kept in a secret gist of the user's account; keys and tokens stay on each PC ([1494db5](https://github.com/TGIANN/fivem-portal-push/commit/1494db514fc699fa5b0146f8104f00a62fa3b65d))


### Bug Fixes

* **sync:** a fresh install's defaults are copied so in-place edits never change them, a setting saved during a sync is kept, synced folders get the window's own checks, settings a newer version added are kept ([aadade1](https://github.com/TGIANN/fivem-portal-push/commit/aadade1375b72374a50304ac089aa11643d25355))
* **sync:** settings from GitHub are checked like the window's, lists merge item by item, a PC's first sync keeps its own changes, a concurrent write is merged in, sync waits for pushes; the update API address and MCP stay on each PC ([6d3c3db](https://github.com/TGIANN/fivem-portal-push/commit/6d3c3db0e62299052573b09f86d57b149d0d6e71))
* the .tlua rule reads every Lua comment form, takes a lone **/ pattern as folders only, and covers extra content; a .tlua saved after its build shows in the checks ([f2866f1](https://github.com/TGIANN/fivem-portal-push/commit/f2866f1e1aecdb806bd27c2239e06836d56637a6))
* **zip:** keep ui/project (NUI source) out of every zip ([1ea4821](https://github.com/TGIANN/fivem-portal-push/commit/1ea482174cdfb251d1deebd719c2a2765551a6d9))
* **zip:** the zip is written only after every check passed; tests for extras and the open source copy ([5997616](https://github.com/TGIANN/fivem-portal-push/commit/59976161a586586554f9f60e92073c417a50efbe))

## [1.11.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.10.1...v1.11.0) (2026-12-07)


### New Features

* script tags - default In development and Discontinued, your own tags with colours, several per script, shown and filtered in the script list, Beta added by itself to beta versions; link_script takes tags over MCP ([a164199](https://github.com/TGIANN/fivem-portal-push/commit/a164199aa3c4b35dec2b6e31192d3417a6648a31))


### Bug Fixes

* the next version after a beta is the next beta (1.0.0-b11 -&gt; 1.0.0-b12), not a patch of the main version ([76168ea](https://github.com/TGIANN/fivem-portal-push/commit/76168ea97935a64fe1ff4522dc0f92614caaa557))

## [1.10.1](https://github.com/TGIANN/fivem-portal-push/compare/v1.10.0...v1.10.1) (2026-12-04)


### Bug Fixes

* a push saves the Discord tag for its own script, not as the default (the next script without a tag pinged the previous script's role) ([c8b6b76](https://github.com/TGIANN/fivem-portal-push/commit/c8b6b76daafa918388b4ce3e3bfe5aa2923b25d4))

## [1.10.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.9.0...v1.10.0) (2026-12-04)


### New Features

* changelog in the git commit body, and no push from a repo behind its remote ([#12](https://github.com/TGIANN/fivem-portal-push/issues/12)) ([29a7b89](https://github.com/TGIANN/fivem-portal-push/commit/29a7b89e655e9cd59b4feb22c8593332f302f1f3))

## [1.9.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.8.0...v1.9.0) (2026-12-04)


### New Features

* MCP server so AI tools can list, plan and push scripts ([f16e5d4](https://github.com/TGIANN/fivem-portal-push/commit/f16e5d48d05a1219cb8e5aa020fdf857b8f3c9c8))
* push many scripts in one run with --batch &lt;jobs.json&gt; ([bc6ad7a](https://github.com/TGIANN/fivem-portal-push/commit/bc6ad7a012a572e492dfaefcc868900a52579acc))


### Bug Fixes

* batch push follows each script's git commit and push setting ([8a58eb6](https://github.com/TGIANN/fivem-portal-push/commit/8a58eb680172ed614637e8511e90a71c82c12c69))
* show why the portal refused a version ([3722572](https://github.com/TGIANN/fivem-portal-push/commit/3722572c7b9fbb2090322d5fd73a1495884ca3d5))

## [1.8.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.7.0...v1.8.0) (2026-12-03)


### New Features

* create the portal asset of a script that has none with its first push ([7da1fda](https://github.com/TGIANN/fivem-portal-push/commit/7da1fdae0a2b2807dcb40eb7b0ea1a0ed71f19c7))

## [1.7.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.6.2...v1.7.0) (2026-12-02)


### New Features

* push an open source copy of every version to a second asset, and create that asset from the app ([9604595](https://github.com/TGIANN/fivem-portal-push/commit/960459523dcad1ece0d87c92fc8a95e9d249b26e))


### Bug Fixes

* open the browser login tab in the window of the tab that started it ([7786ffa](https://github.com/TGIANN/fivem-portal-push/commit/7786ffa93a937dabf4b609aad4bc6f52e66513da))
* run the secret check before pushing only the open source copy ([04dba9a](https://github.com/TGIANN/fivem-portal-push/commit/04dba9a3e37630082281dbf2d16c07f83cd53ab7))

## [1.6.2](https://github.com/TGIANN/fivem-portal-push/compare/v1.6.1...v1.6.2) (2026-12-01)


### Bug Fixes

* upload through the portal's new part-upload flow and clean up half-made versions after a failed push ([d653eeb](https://github.com/TGIANN/fivem-portal-push/commit/d653eeba35afd8e63e5099925c92e384f70d400b))

## [1.6.1](https://github.com/TGIANN/fivem-portal-push/compare/v1.6.0...v1.6.1) (2026-11-28)


### Bug Fixes

* show server check progress, stop the 5 minute wait when auto update is turned on, and fix the filter tabs ([7744b25](https://github.com/TGIANN/fivem-portal-push/commit/7744b25902e98ff44dffbc0e47502cedc01b0af2))

## [1.6.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.5.0...v1.6.0) (2026-11-28)


### New Features

* keep server folders up to date with granted assets ([1248dcd](https://github.com/TGIANN/fivem-portal-push/commit/1248dcd1b1a3ea16c803e8a62312aa6aa469d61e))


### Bug Fixes

* never auto-update name-only matches or replace unrelated bundled folders ([bc7903a](https://github.com/TGIANN/fivem-portal-push/commit/bc7903a6d3903eaed1bbec44f0f6eee32707749d))

## [1.5.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.4.1...v1.5.0) (2026-11-18)


### New Features

* ask once per batch which taken folders to replace or skip when unzipping downloads ([bc06d75](https://github.com/TGIANN/fivem-portal-push/commit/bc06d75c3e38132db9051651c207e538a6bf147e))

## [1.4.1](https://github.com/TGIANN/fivem-portal-push/compare/v1.4.0...v1.4.1) (2026-11-16)


### Bug Fixes

* stop reading granted versions in the background and explain Cfx.re firewall blocks ([68c2fc0](https://github.com/TGIANN/fivem-portal-push/commit/68c2fc0625d54a1abe127ca4910b24019081a723))

## [1.4.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.3.0...v1.4.0) (2026-11-16)


### New Features

* download versions and assets in bulk, escrow whole server folders, page-based layout ([48d9a63](https://github.com/TGIANN/fivem-portal-push/commit/48d9a63b8805a0ac402ff142f052a4b00c6cbbef))


### Bug Fixes

* harden unzip ownership, escrow version replacement and folder checks ([a58fffa](https://github.com/TGIANN/fivem-portal-push/commit/a58fffaeb68ad41737bcba03ee66137713f335a8))
* only replace unzipped folders the same asset made, and retry portal lists on 500 ([031780f](https://github.com/TGIANN/fivem-portal-push/commit/031780f729a9649298334955185f356d38d39d98))
* skip .claude and CLAUDE.md in every zip by default ([73ae93b](https://github.com/TGIANN/fivem-portal-push/commit/73ae93b704ff5199fcf606bf588e899efe7472ad))

## [1.3.0](https://github.com/TGIANN/fivem-portal-push/compare/v1.2.0...v1.3.0) (2026-11-09)


### New Features

* cancel a push until the upload is finished ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* check GitHub for new releases and install them from an update screen ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* compare fxmanifest.lua with the zip for missing files, wrong upper or lower case and excluded files ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* replace a version that is already on the portal ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* save the role and package per script as soon as you pick them ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* scan files going into the zip for webhooks, tokens, API keys and database passwords, and block the push on a sure match ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* set the build folders in Settings, with ui/app and web/app as new defaults ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* show the push history of each script ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))


### Bug Fixes

* a script at the top of its own git repo no longer shows as not in a repository ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* do not announce a replaced version unless a post switch is turned on ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* save settings, secrets and history through a temporary file so a crash can not leave half a file ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* **security:** check paths and versions from the interface in the main process ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* **security:** login server only answers requests for 127.0.0.1, limits the body size, and the login window denies browser permissions ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* **security:** never run a repo's own git filters or hooks during status and diff ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* **security:** never zip more kinds of secret files such as .netrc, .pgpass, .docker, .kube and key stores ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* **security:** run the main window in a sandbox and stop it from navigating away from the app ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* **security:** start git from its absolute path so a git.exe inside a resource can not run ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* **security:** turn off the Electron switches that let other programs run code through the app, and encrypt the portal cookies ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))


### Performance

* minify the interface code ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* read the zip tree of very large scripts faster ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))
* scan many separate git repos in parallel ([69b3d1e](https://github.com/TGIANN/fivem-portal-push/commit/69b3d1e8fbcee8b03e3f35fcb6d826c6e050887a))

## 1.2.0 - 2026-10-17

### Added

- **Site posts the Discord announcement** (Settings, Update API). When your update API implements the two optional endpoints, `GET <url>/roles` and `POST <url>/<id>/announce`, the role picker lists your site's roles and the site posts the announcement after the images. The app skips its own Discord post in that push. See [docs/update-api.md](docs/update-api.md).
- **Allow @here and @everyone** switches in Settings, Update post. Both are off by default. When one is on, it shows up in the script's tag list (bot mode) or as a button next to the role ID (webhook mode), and the post pings with it. While a switch is off, the app refuses to send that tag.

## 1.1.3 - 2026-10-16

### Security

- On Windows, zip rules ignore upper and lower case like the file system does, so `Server.CFG` or `.ENV` are skipped too.
- Extra content sources are resolved to their real path on disk before they are checked, and that same path is zipped. Windows aliases such as a trailing dot (`server.cfg.`), an NTFS stream (`server.cfg::$DATA`) or a short 8.3 name can no longer slip past the secret file check.
- Names inside the zip can not use characters Windows rejects (`< > : " | ? *`) or end in a dot or space, so buyers can unpack it cleanly.
- Only images picked with **Add images** can be uploaded with an update.
- A key, token or webhook URL is not saved at all when Windows can not encrypt it.
- Links opened from the app must be `https`.
- Requests to the update API, Discord and Tebex give up after 30 seconds (2 minutes for uploads) instead of hanging the push.
- The update API answer is checked: the `id` may only use letters, digits, `-` and `_`, and `linkLabel` loses brackets and line breaks before it goes into the Discord post. Server messages are cut at 300 characters.
- Role tags are only sent for numeric role IDs, and the Discord post never pings `@everyone` or `@here`.

## 1.1.2 - 2026-10-16

### Security

- Files that usually hold passwords or keys are never zipped, in the script folder or in extra content: `server.cfg`, `.env*`, `.git`, `.ssh`, `.gnupg`, `.aws`, `.git-credentials`, `.npmrc`, `id_rsa*`, `id_ed25519*`, `id_ecdsa*`, `*.key`, `*.pem`, `*.pfx`, `*.p12`. A `.portalbundle` entry that points at one of them is refused.
- Your home folder, or a folder that holds it, no longer counts as a place extra content may come from, even when it is a git repo or a script folder.

## 1.1.1 - 2026-10-16

### Security

- Extra content sources from `.portalbundle` must sit inside the script's git repo or one of your script folders, and never in the app's own data folder. Links that point outside are followed and checked too. Before this, a `.portalbundle` that came with someone else's resource could add any file on your PC to the portal upload.

## 1.1.0 - 2026-10-16

### Added

- **Update post.** After the portal upload is live, post the update to your own site and/or Discord in the same push. It carries the update notes, the changed files from the changelog, the Tebex package, a role to tag and up to 10 images.
  - **Update API:** any site can take the updates through three small endpoints behind a Bearer key. Every field and answer is described in [docs/update-api.md](docs/update-api.md).
  - **Discord:** send with a webhook, or with a bot token and channel ID. The bot mode lists the server roles to tag.
  - **Tebex:** pick the package from your store with the public key. It is matched by name the first time and remembered per script.
  - A failed post does not undo the upload. The git step still runs, and **Post update again** retries the post.
- **Settings window** (gear button in the sidebar):
  - choose which switches start on for every script: GitHub commit and push, update API, Discord
  - set up the update API, Discord and Tebex connections, each with a **Test connection** button
- **Extra content in the zip.** Add other resources (a shared library, a bridge) or loose files like install notes to the same upload. They sit next to the script folder at the zip root and can be renamed inside the zip. The list is saved to `.portalbundle` in the script folder, and each extra folder uses its own `.portalignore`.

### Changed

- The update API key, Discord bot token and webhook URL are stored encrypted with Windows DPAPI in `secrets.json`, apart from `config.json`. The window never receives them back.
- The GitHub switch only remembers a script's choice when it differs from the default in Settings. Changing the default resets those saved choices.
- The sidebar header fits the app name next to its buttons again.

## 1.0.0 - 2026-10-12

First public release.

- Lists every FiveM resource in your folders, changed scripts first
- Shows the versions already on the Cfx.re Portal and suggests the next one
- Writes the version into `fxmanifest.lua`; `-b1` style versions upload as a beta
- Frees a slot when the asset already has 5 versions
- Zips the resource with your `.portalignore` rules and uploads it
- Prefills the changelog from git
- Optionally commits the folder and pushes it to GitHub
- Logs in through the browser you already use, without copying cookies
