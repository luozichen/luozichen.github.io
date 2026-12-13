#!/usr/bin/env python3
"""Build static site pages, JS bundle, Chinese mirrors, and sitemap from modular sources.

Zero external dependencies (Python 3 stdlib only). Implementation lives in scripts/sitebuild/.

Usage:
  python3 scripts/build.py          # build everything and run validation checks
  python3 scripts/build.py --check  # validate existing built files without rewriting
  python3 scripts/build.py --watch  # watch source files, rebuild on save, and serve locally
"""

from __future__ import annotations

import pathlib
import sys

_SCRIPTS_DIR = str(pathlib.Path(__file__).resolve().parent)
if _SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, _SCRIPTS_DIR)

from sitebuild import build_all, main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
