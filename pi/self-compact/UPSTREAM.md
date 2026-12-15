# Upstream pin

- Repository: https://github.com/disler/self-compact-pi-agent
- Commit: `576fe4abda021849f5cde5b6f5796467ffa4bcbd`
- Archive: https://codeload.github.com/disler/self-compact-pi-agent/tar.gz/576fe4abda021849f5cde5b6f5796467ffa4bcbd
- Archive SHA-256: `9583d476d9a843d54f619b86957f4e233dc81b2b2070e61e49a9590c6241791e`
- Vendored subset: `apps/self-compact/`, root `README.md`, root `LICENSE`.
- Vendor files are unchanged. `upstream.sha256` records the retained files. Run `shasum -a 256 -c upstream.sha256` from this directory.
- License: MIT; see `upstream/LICENSE`.

Upstream targets Pi 0.85.1 and Node 24 tests. This POC runs on the installed Pi (verified on 1.10.0 and 1.8.0) with Node 22.19.0 or newer. The launcher uses an adapter, not a fork of the state machine. The adapter selects installed Pi's native summarizer instead of upstream's version-sensitive summary wrapper.
