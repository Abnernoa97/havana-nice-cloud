#!/usr/bin/env python3
"""Fail-closed boundary for HAVANA CLOUD NATIVO LAB (PR #39).

This script is intentionally NON-MUTATING. It permits work in the isolated
nativePilot source-set, JVM tests and docs while rejecting any change to
the deployed PWA, Cloudflare source, original Android app, or Android shared
source as frozen at the owner's explicit protection request.

Changing the frozen reference or weakening this guard needs a NEW explicit
owner decision. A successful CI run is NOT permission to merge or deploy.
"""
from __future__ import annotations

from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]

# Verified immutable snapshots at the owner's freeze request (20 Oct 2026).
OFFICIAL_MAIN = "cb3b651b644125f92738a805983b382f6877795d"
ISOLATED_PILOT_SNAPSHOT = "249ccebeb40d0584fc16b9e6b2e862296a983f78"

# Every path used by the existing PWA, worker and public build that must not
# be changed even when the native-only feature is developed in the pilot.
PWA_PROTECTED = [
    "src", "public", "worker", "functions", "migrations",
    "index.html", "package.json", "package-lock.json", "npm-shrinkwrap.json",
    "vite.config.ts", "vite.config.js", "tsconfig.json", "tsconfig.app.json",
    "tsconfig.node.json", "wrangler.jsonc", "wrangler.toml",
    "postcss.config.js", "postcss.config.cjs",
]

# Unlike an entirely separate repository, prior pilot changes already exist
# in common Android Kotlin classes. Pin those bytes to the last APPROVED pilot
# snapshot: after this guard, NO further edit/add/delete in android/main,
# debug/release, or common Gradle config may pass the pilot's CI.
ANDROID_FROZEN = [
    "android/app/src/main", "android/app/src/debug", "android/app/src/release",
    "android/app/src/androidTest",
    "android/app/build.gradle", "android/build.gradle",
    "android/settings.gradle", "android/gradle.properties",
    "android/gradle", "android/gradlew", "android/gradlew.bat",
    "android/app/proguard-rules.pro",
]

# A pilot PR must never introduce a new publishing or deployment workflow.
# This CI validation workflow is the one allowed workflow for this PR.
APPROVED_PILOT_WORKFLOW = ".github/workflows/android-native-gallery-engine-01-ci.yml"


def git(*args: str) -> str:
    result = subprocess.run(
        ["git", *args], cwd=ROOT, capture_output=True, text=True,
        check=False,
    )
    if result.returncode:
        raise RuntimeError(f"Git verification failed: {args!r}: {result.stderr.strip()}")
    return result.stdout.strip()


def changes_since(commit: str, paths: list[str]) -> list[str]:
    result = git("diff", "--name-only", commit, "HEAD", "--", *paths)
    return result.splitlines() if result else []


def main() -> int:
    failures: list[str] = []
    for commit in (OFFICIAL_MAIN, ISOLATED_PILOT_SNAPSHOT):
        git("cat-file", "-e", commit + "^{commit}")
        ancestor = subprocess.run(
            ["git", "merge-base", "--is-ancestor", commit, "HEAD"],
            cwd=ROOT, check=False,
        )
        if ancestor.returncode:
            failures.append(f"Snapshot missing from pilot ancestry: {commit}")

    pwa_changes = changes_since(OFFICIAL_MAIN, PWA_PROTECTED)
    if pwa_changes:
        failures.append("PWA/Cloudflare source must be BYTE-IDENTICAL to frozen main:\n  " +
                        "\n  ".join(pwa_changes))

    android_changes = changes_since(ISOLATED_PILOT_SNAPSHOT, ANDROID_FROZEN)
    if android_changes:
        failures.append("SHARED Android code/config is FROZEN; only nativePilot-specific " +
                        "sources may change:\n  " + "\n  ".join(android_changes))

    workflow_changes = changes_since(
        ISOLATED_PILOT_SNAPSHOT, [".github/workflows"],
    )
    unapproved = [
        p for p in workflow_changes if p != APPROVED_PILOT_WORKFLOW
    ]
    if unapproved:
        failures.append("Unapproved workflow addition/edit/deletion:\n  " +
                        "\n  ".join(unapproved))

    gradle = (ROOT / "android/app/build.gradle").read_text(encoding="utf-8")
    manifest = (ROOT / "android/app/src/nativePilot/AndroidManifest.xml").read_text(
        encoding="utf-8",
    )
    if (
        "applicationId 'com.havananice.cloud'" not in gradle
        or "applicationIdSuffix '.nativepilot'" not in gradle
        or gradle.count("NATIVE_GALLERY_ENGINE_ENABLED', 'false'") != 2
        or gradle.count("NATIVE_GALLERY_ENGINE_ENABLED', 'true'") != 1
    ):
        failures.append("Production/pilot applicationId or feature flags changed")
    if "HAVANA CLOUD · NATIVO LAB" not in manifest or "<uses-permission" in manifest:
        failures.append("Native pilot label/permissions changed without approval")

    if failures:
        print("FAIL: nativePilot isolation contract violated")
        for failure in failures:
            print("\n" + failure)
        print("\nNO merge, deploy, APK generation or PWA edits are authorized.")
        return 1

    print("PASS: PWA, Worker, shared Android and official build config unchanged.")
    print("PASS: isolated nativePilot identity and feature flags remain protected.")
    print("VALIDATION ONLY — no APK, deploy, merge, or physical performance claim.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError) as exc:
        print(f"FAIL CLOSED: protection could not be verified: {exc}")
        sys.exit(1)
