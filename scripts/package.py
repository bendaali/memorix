"""Package only the runnable Expo/FastAPI project and the internal APK."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

root = Path(__file__).resolve().parents[1]
out = root / "output"
apk = out / "Memorix-Demo.apk"
if not apk.exists():
    apk = root / apk.name
archive = out / "Memorix-Submission.zip"
patterns = """
README.md DEMO.md .env.example .gitignore docker-compose.yml
scripts/build-demo.ps1 scripts/package.py
backend/Dockerfile backend/requirements.txt backend/ai_config.json
backend/app/*.py backend/tests/*.py
mobile/.dockerignore mobile/Dockerfile mobile/nginx.conf mobile/app.json mobile/eas.json
mobile/package.json mobile/package-lock.json mobile/tsconfig.json mobile/babel.config.js
mobile/index.ts mobile/App.tsx mobile/src/theme.ts mobile/src/components/*.tsx
mobile/src/lib/*.ts mobile/src/types/*.ts
""".split()


def main():
    files = {apk: apk.name}
    for pattern in patterns:
        paths = sorted(root.glob(pattern))
        if not paths:
            raise FileNotFoundError(pattern)
        for path in paths:
            files[path] = path.relative_to(root).as_posix()
    for path in files:
        if not path.is_file() or path.is_symlink() or path.resolve() != path:
            raise ValueError(f"Missing or unsafe source: {path}")
    out.mkdir(exist_ok=True)
    with ZipFile(archive, "w", ZIP_DEFLATED) as dest:
        for path, name in files.items():
            dest.write(path, "Memorix/" + name, ZIP_STORED if path == apk else ZIP_DEFLATED)
    with ZipFile(archive) as check:
        bad = check.testzip()
        if bad or len(check.namelist()) != len(files):
            raise ValueError(f"Archive failed verification: {bad}")
    sums = "".join(f"{sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in [archive, apk])
    (out / "SHA256SUMS.txt").write_text(sums, encoding="ascii")
    print(f"{len(files)} files verified\n{sums}")


if __name__ == "__main__":
    main()
