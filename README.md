# KVSecure website

The public interface is a set of static files at the repository root.
No package install, runtime fetch, build, telemetry or credentials are needed.
The GitHub example runs in the browser and never contacts a provider.

## Preview locally

Open `index.html` directly or use `python3 -B tools/preview.py`.
The server prints a loopback URL with an automatically assigned port.
Stop it with Ctrl+C. The allowlist excludes the archive, Git metadata and tools.

For release preparation, copy only the five root HTML files, `assets/`,
`screen.css`, `vault.js`, `interface.js` and the unchanged `CNAME`.
Keep `.archive/` out of the public web root. A deployment is a separate decision.

## Check a change

- `python3 -B tools/check.py` checks pages, internal destinations, assets and domain.
- `node --check vault.js` and `node --check interface.js` check the scripts.
- `python3 -IB tools/check_source.py ../kv-secrets-src` imports a trusted source
  checkout using Python 3.11–3.13 with its dependencies. It parses commands
  and evaluates a simulated policy. It never dispatches a product command.
- `python3 -B tools/preview_check.py OUTPUT_DIRECTORY` uses an existing
  Python Playwright and Chromium installation. It exercises the site on an
  ephemeral loopback port, takes screenshots and closes the server. Use a
  new output directory outside the site. Add `--render-still` after changing
  the model and review the generated WebP before replacing the still.

The 3D illustration projects rounded, layered geometry onto Canvas 2D.
Pointer drag changes the camera, scroll separates the layers, and the
arrow keys and Home provide keyboard controls. The renderer suspends its
frame loop out of view. Reduced motion starts paused. The WebP fallback
is a frame of this same model, used when scripting or canvas is unavailable.

## Claim map for maintainers

Reference revision `31ba4f994a17ca2dafea30245d780091fc9ceb94` of kv-secrets.
The guide covers the 0.4.0 pre-release. PyPI lists 0.3.0 as withdrawn.
HTTP 200 confirms that the listing exists. Also check the version and
`info.yanked` in PyPI's package JSON before describing a release as current.
PyPI is the only external web destination on the site. Keep support and
private reports on email. The source repository requires an account with
access, so the public pages omit links into it. Before a release, verify
the package version and links signed out. When versions change, update
both footers, the quickstart, install section, guide badge and site checks.
Check that the documented build is on PyPI before switching to a package install.
The HTTP illustration assumes a new project vault in local approval mode,
a GitHub token with the right access and the accepted starter settings.

| Topic | Implementation to recheck |
| --- | --- |
| Package name, CLI entry point, Python support | `pyproject.toml`, `kv/_entry.py`, `kv/cli.py` build_parser and COMMANDS |
| Init, key prompts, optional 2FA and control question | `kv/cli.py` cmd_init, _init_first_approval, _ask_agents_control, _setup_mutate |
| Service and editor choices, scope, operator guidance | `kv/setup_catalog.py`, `kv/cli.py` _EDITOR_CONFIGS and cmd_setup, `kv/agent_rules.py` |
| Disk and memory | `kv/config.py` _init_project, `kv/crypto.py` wrap_key_v4, `kv/store.py` _write_secret_record, _load_index and master_key, `kv/agent.py` cache and redaction handling |
| MCP visibility and interprocess handoff | `kv_mcp/server.py` profile and vault gates, `kv_mcp/tools.py` TOOLS and handle_kv_api, `kv/agent.py` _handle_api_call |
| Deny by default, older read exception and service binding | `kv/broker_policy.py` default_http_policy, evaluate_provider_http_request and evaluate_http_policy, `kv/setup_catalog.py` starter_rules |
| Sign, decline, retry, recheck and spend | `kv/cli.py` _approve_call_permit, `kv/owner_approval.py`, `kv/approval_render.py`, `kv/agent.py` _prepare_api_permit, `kv/approval_verify.py` permit_for_call and spend_permit |
| Mismatch does not spend a permit | `tests/test_permits_p4.py` test_changed_call_does_not_spend_the_real_permit |
| Owner channel and platform limits | `kv/owner_terminal.py` _check, _check_windows and open_terminal, `kv/approval_page.py` local page startup, `kv/next_step.py` |
| GitHub address, bearer auth, redirect refusal, response filtering and return shape | `kv/providers.py` get_provider and make_api_call, `kv_mcp/tools.py` handle_kv_api |
| Command grants, counts, scoped POSTs and fallback | `kv/agent.py` _find_run_grant, _wallet_candidate and run handler, `kv/grants.py`, `kv/capabilities.py`, `kv/saved_passes.py`, `kv/sandbox.py` classify_command and wrap_argv |
| Claude hook checks and scope | `kv/hook.py` _pre_hook, _glob_selects_tracked and main, `kv/cli.py` cmd_setup |
| Unavailable features | `kv/cli.py` _refuse_unavailable_command, `kv_mcp/server.py` vault gate and `kv/agent.py` dispatch |
| Private security reports | `SECURITY.md` in the reference checkout |

The illustrative issue request follows [GitHub’s issue endpoint](https://docs.github.com/en/rest/issues/issues#create-an-issue).
The trace is explanatory and abbreviates prompts and response fields.

## Assets

Inter is distributed under the SIL Open Font License in `assets/Inter-OFL.txt`.
Claude, Cursor, OpenAI and Windsurf marks come from
[Lobe Icons](https://github.com/lobehub/lobe-icons) under `assets/icons-LICENSE.txt`.
Editor and service marks identify configuration targets. The site and 3D
scene use local assets only.
