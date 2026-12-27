"""Compare the first independently maintained web build with the reviewed publication."""

from hashlib import sha256
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
reference = json.loads((ROOT / 'tests/web-v9.9.1.sha256.json').read_bytes())
tree = (Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'dist') / 'web/zh/jisuanji'
actual = {p.relative_to(tree).as_posix(): sha256(p.read_bytes()).hexdigest()
          for p in tree.rglob('*') if p.is_file()}
if actual != reference:
    differing = sorted(name for name in set(actual) | set(reference) if actual.get(name) != reference.get(name))
    raise SystemExit(f'Publication baseline differs: {differing}')
print(f'{len(actual)} files match the v9.9.1 publication byte for byte')
