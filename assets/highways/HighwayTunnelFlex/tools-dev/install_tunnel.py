"""Install Highway_Tunnel into the local Vitruvius Assets library and verify the installed copy."""
from pathlib import Path
import json
import os
import struct
import subprocess

from build_tunnel import ASSET_UID, REPO_ROOT, VITRUVIUS_ROOT

SCHEMATICS_ROOT = Path(os.environ["APPDATA"]) / "ModrinthApp/profiles/Bestes_projekt_1.26.3/liskov/local/schematics"
LIBRARY_DIR = SCHEMATICS_ROOT / "Vitruvius Assets" / ASSET_UID
HWY_DIR = SCHEMATICS_ROOT / "highway"

LASM_SRC = REPO_ROOT / "Highway_Tunnel.lasm"
VGS_SRC = REPO_ROOT / "Highway_Tunnel.vgs"
PNG_SRC = REPO_ROOT / "Highway_Tunnel.png"


def check_png(path):
    raw = path.read_bytes()
    assert raw[:8] == b"\x89PNG\r\n\x1a\n", "invalid PNG signature"
    w, h = struct.unpack(">II", raw[16:24])
    assert w <= 384 and h <= 384, f"PNG too large for Vitruvius reader: {w}x{h}"
    assert len(raw) <= 2_000_000, f"PNG over 2MB: {len(raw)}"
    return w, h, len(raw)


def verify_installed_cli(lasm_path):
    java_candidates = list((Path(os.environ.get("APPDATA", "")) / "ModrinthApp/meta/java_versions").glob("zulu25*/bin/java.exe"))
    if not java_candidates or not (VITRUVIUS_ROOT / "gradlew.bat").exists():
        return None
    java = java_candidates[0]
    env = {**os.environ, "JAVA_HOME": str(java.parents[1])}
    arg_str = f'eval "{lasm_path}"'
    cmd = [str(VITRUVIUS_ROOT / "gradlew.bat"), "-q", "workbenchCli", "-x", "compileJava", "-x", "processResources", f"--args={arg_str}"]
    p = subprocess.run(cmd, cwd=str(VITRUVIUS_ROOT), env=env, capture_output=True, encoding="utf8", errors="replace")
    msg = p.stdout + p.stderr
    if p.returncode != 0 or "blocks=" not in msg:
        raise RuntimeError(f"Installed asset CLI verification failed:\n{msg[-1500:]}")
    for line in msg.splitlines():
        if "blocks=" in line:
            return line.strip()
    return msg.strip()


if __name__ == "__main__":
    assert LASM_SRC.exists(), f"Missing {LASM_SRC}"
    assert VGS_SRC.exists(), f"Missing {VGS_SRC}"
    assert PNG_SRC.exists(), f"Missing {PNG_SRC}"

    w, h, nbytes = check_png(PNG_SRC)
    lasm_obj = json.loads(LASM_SRC.read_text(encoding="utf8"))
    # Give a clear distinct library display name alongside legacy "Highway Tunnel HDA"
    lasm_obj["name"] = "Highway Tunnel Flex"
    lasm_bytes = json.dumps(lasm_obj, indent=2).encode("utf8")
    LASM_SRC.write_bytes(lasm_bytes)

    targets = {
        LIBRARY_DIR / "asset.lasm": lasm_bytes,
        LIBRARY_DIR / "preview.png": PNG_SRC.read_bytes(),
        HWY_DIR / "Highway_Tunnel.lasm": lasm_bytes,
        HWY_DIR / "Highway_Tunnel.vgs": VGS_SRC.read_bytes(),
        HWY_DIR / "Highway_Tunnel.png": PNG_SRC.read_bytes(),
    }

    for dst, data in targets.items():
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(data)
        assert dst.read_bytes() == data

    print(f"Installed 'Highway Tunnel Flex' ({ASSET_UID}):")
    for dst in targets:
        print(f"  - {dst} ({dst.stat().st_size:,} bytes)")
    print(f"Thumbnail verified: {w}x{h} ({nbytes:,} bytes)")

    cli_out = verify_installed_cli(LIBRARY_DIR / "asset.lasm")
    if cli_out:
        print("Installed library asset verified via Vitruvius CLI:", cli_out)
