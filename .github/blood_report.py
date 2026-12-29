"""Publish the result of a Blood run from a clean checkout on a separate runner."""
import os
from pathlib import Path
import re
import subprocess


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def report(version, outcome, repo, sha, run_url):
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Unexpected Blood version")
    release = f"https://github.com/anomalyco/blood/releases/tag/v{version}"
    evidence = f"[Blood {version}]({release}) · [Workflow log]({run_url}) · Tested commit {sha}"

    if outcome == "failure":
        title = f"Blood {version} compatibility check failed"
        titles = run("gh", "issue", "list", "--state", "open", "--limit", "1000",
                     "--json", "title", "--jq", ".[].title")
        if title not in titles.splitlines():
            print(run("gh", "issue", "create", "--title", title, "--body",
                      f"The check, tests or examples failed. See the failing step in the log.\n\n{evidence}"))
        else:
            print("An open issue already tracks this failure.")
        return

    if outcome != "success":
        raise ValueError("Unexpected test outcome")
    readme = Path("README.md")
    text = readme.read_text(encoding="utf-8")
    match = re.search(r"^Tested (?:with|on) (?:\*\*)?Blood (\d+\.\d+\.\d+)", text, re.M)
    if not match:
        raise ValueError("Missing Blood compatibility line in README.md")
    current = match[1]
    if tuple(map(int, version.split("."))) <= tuple(map(int, current.split("."))):
        print(f"Blood {current} is already documented. No update needed.")
        return

    branch = f"automation/blood-{version}"
    if run("gh", "pr", "list", "--head", branch, "--base", "main", "--state", "all",
           "--json", "number", "--jq", ".[].number"):
        print("A PR already exists or was previously closed for this version.")
        return
    if run("git", "ls-remote", "origin", "refs/heads/main").split()[0] != sha:
        print("main changed during testing. The next run will test the new commit.")
        return

    title = f"Update tested Blood version to {version}"
    readme.write_text(text[:match.start(1)] + version + text[match.end(1):], encoding="utf-8")
    if run("git", "ls-remote", "origin", f"refs/heads/{branch}"):
        # Retry after a failed PR creation only if the remote tree matches this run.
        run("git", "fetch", "origin", f"refs/heads/{branch}")
        run("git", "diff", "--exit-code", "FETCH_HEAD", "--")
    else:
        run("git", "-c", "user.name=github-actions[bot]", "-c",
            "user.email=41898282+github-actions[bot]@users.noreply.github.com",
            "commit", "-m", title, "--", "README.md")
        run("git", "push", "origin", f"HEAD:refs/heads/{branch}")

    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
        print(f"[Review the proposed update](https://github.com/{repo}/compare/main...{branch}?expand=1)",
              file=summary)
    print(run("gh", "pr", "create", "--base", "main", "--head", branch, "--title", title,
              "--body", f"Checks, tests and any examples passed. Only the README compatibility line changes.\n\n{evidence}"))


if __name__ == "__main__":
    repo = os.environ["GITHUB_REPOSITORY"]
    report(os.environ["VERSION"], os.environ["OUTCOME"], repo, os.environ["GITHUB_SHA"],
           f"https://github.com/{repo}/actions/runs/{os.environ['GITHUB_RUN_ID']}")
