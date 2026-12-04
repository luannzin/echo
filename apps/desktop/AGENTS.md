# apps/desktop

## Purpose

The Tauri shell around `apps/web/out`. It exists for the things a webview cannot do for itself, and
for nothing else: the embedding model, the window frame, saving a file, switching on WebKitGTK's
spell checker, handing over a picture that was dropped or pasted, and the MCP server that lets an
assistant on this machine reach echo.

## Ownership

- Owns `src-tauri/**`: the Rust crate, `tauri.conf.json`, the bundle icons and the capability files.
- Does not own the domain. There is no note, folder, category or task type anywhere in this crate,
  and adding one is the boundary breaking.

## Local Contracts

- **No business logic in Rust.** Every module here answers "what can the webview not do?" and
  carries the measurement or the platform fact that answers it. `src/lib.rs` runs the embedding
  model natively because WebKitGTK leaks ~50MB an inference and never returns it; `src/mcp.rs`
  serves MCP because a second process cannot open PGlite's IndexedDB store and would corrupt it if
  it could.
- **The MCP server knows a tool has a name, a description and a JSON Schema, and nothing more.** The
  web app declares the whole registry through `mcp_ready` and answers every call through
  `mcp_reply`; `src/mcp.rs` forwards and rewraps. Adding, changing or removing a tool is a change to
  `apps/web/shared/lib/mcp.ts` and to no file here. What the tools are, and which of them are
  deliberately absent, is `docs/ARCHITECTURE.md` rule 12.
- **The port is the web app's to name, and it never changes.** `mcp_start` binds what it is given
  and falls back to nothing: an address a client was configured with months ago has to keep working,
  and a server quietly listening somewhere the reader was never told about is worse than one that
  says it could not start. The number lives in `apps/web/shared/lib/mcp.ts` because the settings
  screen has to say it out loud when something else is holding it.
- **The registry is pushed up, never pulled down.** MCP's `initialize` carries the server's
  instructions and `get_info` is synchronous, so it cannot wait on a webview. The web app sends the
  instructions and tool list at startup and again after every reload, and the Rust side holds the
  last copy.
- **Three guards on the port, none of them optional.** Loopback bind, `Host` and `Origin`
  validation, and a bearer token in the reader's config directory at `0600`. A local port is not an
  authentication boundary — every other process on the machine can reach it. The server is off until
  the reader turns it on in settings.
- **A dropped file reaches the page as a path, and only that path becomes readable.** Tauri's own
  drag-drop handler stays on, because the page cannot take a dropped file by itself: measured on
  WebKitGTK 2.52, a file dragged from a file manager arrives with `types` of `text/uri-list` and
  `text/html`, no `Files`, an empty `files` and an empty `text/uri-list` on `drop`. So
  `on_window_event` in `src/lib.rs` puts each dropped path in the fs plugin's scope, and
  `capabilities/default.json` grants `fs:allow-read-file` with no scope of its own: the page can read
  a file the reader dropped on the window and nothing else on the disk.
- **A pasted picture on Linux is read through GTK.** WebKitGTK hands a page's `paste` event no
  picture either: measured on 2.52, a screenshot arrives with no types, a browser's "copy image" as
  `text/html` alone, a file copied in a file manager as its path. `pasted_picture` in `src/lib.rs`
  reads the clipboard on the main thread, where GTK's clipboard and its pixbufs live, and answers
  with PNG bytes or the copied picture file's own bytes; on the other platforms it answers with
  nothing, because their webviews hand the picture over themselves.
- **The CSP's `img-src` carries `blob:`** because a note's pictures are drawn from object URLs made
  from the bytes in PGlite. Without it they are blocked in this window only: the web build declares
  no CSP of its own.
- **Every Tauri plugin arrives with the feature that asked for it.** `Cargo.toml` says which feature
  that was, on the line above the dependency. A plugin added speculatively is a permission the
  reader granted for nothing.
- **The model runs the same weights the browser runs** — the quantized ONNX from the same
  repository, one text per inference. Two runtimes writing one vector space only works while both of
  those hold.

## Work Guidance

- Rust is formatted with `cargo fmt`. The repo's Biome config does not reach this crate.
- A guard that protects the reader's notes leaves a test behind. `src/mcp.rs` tests the token
  comparison and the tool-annotation passthrough; neither needs a window.

## Verification

```bash
cargo fmt --check && cargo check && cargo test
```

Run from `src-tauri/`. The two `#[ignore]` tests in `src/lib.rs` download ~135MB of weights and are
run deliberately with `cargo test -- --ignored --nocapture`.

The desktop window itself has never been exercised by an automated check — see `docs/STATE.md`.
`.github/workflows/check.yml` runs the three commands above on every push, and
`.github/workflows/release.yml` builds every installer on a tag. Neither opens the window.

**Linux builds are made on the oldest distribution that can build them, never on a developer's own.**
glibc is backward compatible and not forward compatible, so the version a binary links against is
the oldest it will ever run on: built on a current Ubuntu, `echo-notes` asks for `GLIBC_2.43` and
Debian refuses to start it.

The oldest is not the oldest runner, though. `fastembed` links ONNX Runtime as a prebuilt static
library and that library needs glibc 2.38 — `__isoc23_strtol` and libstdc++'s `_M_replace_cold` do
not exist before it — so on `ubuntu-22.04` the link fails and there is no binary at all. `cargo
check` will not catch that; it never links. `cargo test` and the release build both do.

So both workflows use `ubuntu-24.04` and the floor is its glibc 2.39, which is a fact about the
embedding runtime rather than a choice: **Debian 12 is under it and cannot run these builds; Debian
13 is over it.** Lowering it means supplying an ONNX Runtime built against an older glibc — the
official releases are manylinux — through `ORT_LIB_PATH` instead of the one ort downloads. Until
then `release.yml`'s `glibc floor` step reads the built binary's symbols back and fails if they ask
for more than 2.39, so the number moving is always a diff.

`icons/icon.icns` is what the macOS bundler wants and the only bundler that wants it. It is
generated by `scripts/icons.mjs` with everything else in `icons/` and listed in `tauri.conf.json`'s
`bundle.icon`; a missing one fails the macOS build and nothing else.

## Child DOX Index

No children. `src-tauri/**` is one crate and one contract.
