"""Keep both web skills independently installable. Verify by default."""

import argparse
from pathlib import Path

SKILLS = Path(__file__).resolve().parents[1] / "skills"
SOURCE = SKILLS / "web-design-engineer"
TARGET = SKILLS / "static-website-builder"
TOKENS = "assets/design-tokens.css"
TEMPLATE_TOKENS = "assets/static-site-template/design-tokens.css"


def check_web_design(*, write=False):
    for name in (TOKENS, "references/design-system.md", "scripts/review-page.mjs", "scripts/check-review.mjs"):
        data = (SOURCE / name).read_bytes()
        path = TARGET / (TEMPLATE_TOKENS if name == TOKENS else name)
        if name == "references/design-system.md":
            data = data.replace(TOKENS.encode(), TEMPLATE_TOKENS.encode())
        if path.is_file() and path.read_bytes() == data:
            continue
        if not write:
            raise ValueError(f"{path} differs from {SOURCE / name}. Review changes and run python3 evals/sync_web_design.py --write.")
        path.write_bytes(data)
        print(f"Updated {path.relative_to(SKILLS)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Copy shared design files from web-design-engineer")
    try:
        check_web_design(write=parser.parse_args().write)
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")
    print("Shared web design files match.")
