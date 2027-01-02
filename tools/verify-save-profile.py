"""Fail release validation when the WebView measurement is missing or incomplete."""
import json
import math
import sys
from pathlib import Path

def verify(report):
    if report.get("errors") != [] or not report.get("webview"):
        raise ValueError("WebView did not complete the save profile")
    rows = report["samples"]
    if [r["completed"] for r in rows] != [1, 20, 100, 300, 500]:
        raise ValueError("Missing campaign fixture")
    for r in rows:
        if r["stars"] != 3 * r["completed"]:
            raise ValueError("Failed to restore campaign stars")
        times = sorted(r["ms"])
        if len(times) != 15 or not all(math.isfinite(t) and t >= 0 for t in times):
            raise ValueError("Incomplete timings")
        if r["bytes"] <= 0 or (r["median"], r["p90"]) != (times[7], times[13]):
            raise ValueError("Profile summary does not match its samples")

if __name__ == "__main__":
    verify(json.loads(Path(sys.argv[1]).read_text()))
