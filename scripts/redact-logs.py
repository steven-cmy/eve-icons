"""Removes the User-Agent and any e-mail address from the given log files, in place.

The User-Agent comes from the environment variable USER_AGENT. Files that do not exist are skipped.
"""
import glob
import os
import re
import sys

secret = os.environ.get("USER_AGENT", "")
email = re.compile(r"[\w.%+-]+@[\w.-]+")

for pattern in sys.argv[1:]:
    for path in glob.glob(pattern):
        with open(path, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
        if secret:
            text = text.replace(secret, "[redacted]")
        text = email.sub("[redacted]", text)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(text)
