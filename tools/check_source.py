"""Check site examples against a trusted local kv-secrets checkout, entirely offline.

Run with Python 3.11–3.13 and kv's existing dependencies available:
    python3 -IB tools/check_source.py [path/to/kv-secrets]
Imports product code, but never dispatches a command, opens a vault or calls an API.
"""

import argparse
import re
from pathlib import Path
import sys
import tomllib


COMMANDS = (
    "kv init --location project --service github",
    "kv unlock",
    "kv setup claude-code",
    "kv status",
    "kv doctor",
    "kv lock",
    "kv approvals watch",
    "kv policy http list github",
    "kv guide",
    "kv approvals approve REQUEST_ID",
    "kv approvals deny REQUEST_ID",
)


def check(condition, message):
    if not condition:
        raise SystemExit(f"Source check failed: {message}")


def main():
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument("source", nargs="?", type=Path,
                         default=Path(__file__).resolve().parents[2] / "kv-secrets-src")
    root = options.parse_args().source.resolve()
    for path in ("pyproject.toml", "kv/cli.py", "kv_mcp/tools.py"):
        check((root / path).is_file(), f"missing {root / path}")
    project = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["project"]
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(root))
    from kv import __version__, broker_policy, cli, providers
    from kv_mcp import tools

    for module in (cli, tools, broker_policy, providers):
        check(Path(module.__file__).resolve().is_relative_to(root), f"wrong source for {module.__name__}")
    check(project["name"] == "kv-secrets" and project["version"] == __version__ == "0.4.0",
          "package or version changed")
    check(project["requires-python"] == ">=3.10,<3.14", "supported Python versions changed")
    parser = cli.build_parser()
    version = next(a for a in parser._actions if "--version" in a.option_strings)
    check(version.version == "kv 0.4.0", "CLI version changed")
    code = "".join((Path(__file__).resolve().parents[1] / page).read_text(encoding="utf-8")
                   for page in ("index.html", "docs.html"))
    displayed = set(re.findall(r"<code>(kv [^<]+)</code>", code))
    check(displayed == set(COMMANDS) | {"kv --version", "kv 0.4.0"},
          f"CLI examples have changed: {displayed.symmetric_difference(set(COMMANDS) | {'kv --version', 'kv 0.4.0'})}")
    for command in COMMANDS:
        args = parser.parse_args(command.split()[1:])
        check(args.command in cli.COMMANDS and args.command not in cli.NOT_IN_THIS_RELEASE, command)
        if args.command == "init":
            services, _ = cli._setup_flag_choices(args)
        if args.command == "setup":
            check(args.editor in cli._EDITOR_CONFIGS, command)
    print(f"kv {__version__} · {len(COMMANDS)} examples parsed and available")

    api = tools.TOOLS["kv_api"]
    schema = api["inputSchema"]
    check(api["profile"] == "safe" and "kv_api" in tools.HANDLERS, "kv_api unavailable by default")
    check(set(schema["required"]) == {"provider", "path"} and
          {"method", "body", "permit_id"} <= schema["properties"].keys(), "kv_api inputs changed")
    provider = providers.get_provider("github")
    check(provider["base_url"] == "https://api.github.com", "GitHub origin changed")
    policy = broker_policy.default_http_policy()

    def evaluate(method, path, body=None):
        return broker_policy.evaluate_provider_http_request(policy, "github", provider, method, path, body)

    issues = "/repos/acme/demo/issues"
    check(not evaluate("GET", "/user")["allowed"], "fresh vault must deny GitHub")
    # Apply the real setup mutation to an in-memory configuration only.
    cli._setup_mutate(services)({"broker_policy": {"http": policy}})
    for path in ("/user", "/rate_limit"):
        check(evaluate("GET", path)["allowed"], f"starter read denied: {path}")
    for path in ("/user/repos", "/user?extra=1", issues):
        check(evaluate("GET", path).get("error_code") == "http_policy_denied", f"unexpected read: {path}")
    write = evaluate("POST", issues, {"title": "Fix login"})
    check(not write["allowed"] and write.get("approval_required") and
          write.get("policy_rule") == "starter-writes" and cli._approval_is_risky(method="POST"),
          "example POST must require approval")
    print("kv_api · GitHub origin, default denial, starter reads and issue approval verified")


if __name__ == "__main__":
    main()
