"""Compile and run the host policy tests with Zig's C compiler.

Run from the project root:
    python tools/run_policy_test.py

Requires the ziglang Python package (`pip install ziglang`). This tests the
pure status and refresh rules. It does not test the STM32 HAL or the hardware.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIRMWARE = ROOT / "firmware"


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="sprig-policy-") as build_dir:
        exe = Path(build_dir) / ("test_policy.exe" if sys.platform == "win32" else "test_policy")
        command = [
            sys.executable,
            "-m",
            "ziglang",
            "cc",
            "-std=c11",
            "-Wall",
            "-Wextra",
            "-Werror",
            "-I",
            str(FIRMWARE / "src"),
            "-I",
            str(FIRMWARE / "include"),
            str(FIRMWARE / "src" / "app_policy.c"),
            str(FIRMWARE / "test" / "test_policy.c"),
            "-o",
            str(exe),
        ]
        print("Compiling policy tests with Zig...")
        result = subprocess.run(command, check=False)
        if result.returncode != 0:
            print("Compile failed.")
            return result.returncode
        print("Running policy tests...")
        result = subprocess.run([str(exe)], check=False)
        return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
