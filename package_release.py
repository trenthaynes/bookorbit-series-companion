"""Build a Chrome Web Store ZIP from the extension runtime files."""
import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
RUNTIME_FILES = (
    "manifest.json", "background.js", "server.js", "local-config.js",
    "bookorbit.js", "content.js", "panel-style.js",
    "options.html", "options.js", "options.css",
)


def package(output_dir: Path) -> Path:
    manifest = json.loads((ROOT / "manifest.json").read_text())
    output = output_dir / f"bookorbit-series-companion-{manifest['version']}.zip"
    output_dir.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
        for file in (*RUNTIME_FILES, *manifest["icons"].values()):
            data = (ROOT / file).read_bytes()
            if file == "local-config.js":
                data = b'"use strict";\nconst LEGACY_BOOKORBIT_ORIGIN = "";\n'
            archive.writestr(ZipInfo(file), data, compress_type=ZIP_DEFLATED)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "dist")
    print(package(parser.parse_args().output_dir))
