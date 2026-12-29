"""Publish the result of a Blood run from a clean checkout on a separate runner."""
import json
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
                      f"A package check, test, example or fresh install failed. See the failing step in the log.\n\n{evidence}"))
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
    pulls = f"repos/{repo}/pulls"
    owner = repo.split("/")[0]
    existing = json.loads(run("gh", "api", "-X", "GET", pulls, "-f", "state=all",
                              "-f", f"head={owner}:{branch}", "-f", "base=main"))
    if existing and existing[0]["state"] != "open":
        print("A PR was already closed for this release.")
        return
    if run("git", "ls-remote", "origin", "refs/heads/main").split()[0] != sha:
        print("main changed during testing. The next run will test the new commit.")
        return

    title = f"Update tested Blood version to {version}"
    readme.write_text(text[:match.start(1)] + version + text[match.end(1):], encoding="utf-8")
    run("git", "add", "--", "README.md")
    expected_tree = run("git", "write-tree")
    if run("git", "ls-remote", "origin", f"refs/heads/{branch}"):
        # A retry may reuse only the exact proposed tree on the tested parent.
        run("git", "fetch", "origin", f"refs/heads/{branch}")
        head = run("git", "rev-parse", "FETCH_HEAD")
    elif existing:
        raise RuntimeError("The PR branch was removed")
    else:
        run("git", "-c", "user.name=github-actions[bot]", "-c",
            "user.email=41898282+github-actions[bot]@users.noreply.github.com",
            "commit", "-m", title, "--", "README.md")
        head = run("git", "rev-parse", "HEAD")

    if run("git", "show", "-s", "--format=%T %P", head) != f"{expected_tree} {sha}":
        raise RuntimeError("The branch differs from the tested README-only update")
    if not existing:
        run("git", "push", "origin", f"{head}:refs/heads/{branch}")
        body = f"Checks, tests, examples (if present) and a fresh install passed.\n\n{evidence}"
        number = run("gh", "api", pulls, "-f", "base=main", "-f", f"head={branch}",
                     "-f", f"title={title}", "-f", f"body={body}", "--jq", ".number")
    else:
        number = existing[0]["number"]

    endpoint = f"{pulls}/{number}"
    pr = json.loads(run("gh", "api", endpoint))
    if (pr["user"]["login"] != "github-actions[bot]" or pr["draft"] or pr["state"] != "open"
            or pr["base"]["ref"] != "main" or pr["base"]["sha"] != sha
            or pr["head"]["ref"] != branch or pr["head"]["repo"]["full_name"] != repo
            or pr["head"]["sha"] != head):
        raise RuntimeError("Refusing to merge a changed or non-automation PR")
    print(pr["html_url"])
    # GitHub checks the head again at merge time. Never bypass branch protections.
    result = json.loads(run("gh", "api", "-X", "PUT", f"{endpoint}/merge",
                            "-f", "merge_method=squash", "-f", f"sha={head}"))
    if not result["merged"]:
        raise RuntimeError(result["message"])
    print("Merged verified compatibility update", result["sha"])


if __name__ == "__main__":
    repo = os.environ["GITHUB_REPOSITORY"]
    report(os.environ["VERSION"], os.environ["OUTCOME"], repo, os.environ["GITHUB_SHA"],
           f"https://github.com/{repo}/actions/runs/{os.environ['GITHUB_RUN_ID']}")
