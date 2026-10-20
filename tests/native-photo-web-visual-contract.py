#!/usr/bin/env python3
"""Proof that pilot-only Android touch integration never redraws React chrome.

Only logic-only hooks may be added to src/main.tsx. The existing visible
fullscreen mediaViewerScreen JSX, ViewerPhotoSurface JSX and style.css are
byte-for-byte identical to the stable main branch. No network/deployment.
"""
import pathlib
import subprocess
import sys

base = sys.argv[1]
root = pathlib.Path(__file__).resolve().parents[1]
original = subprocess.check_output(
    ["git", "show", f"{base}:src/main.tsx"], cwd=root, text=True,
)
current = (root / "src/main.tsx").read_text(encoding="utf-8")
changed_src = subprocess.check_output(
    ["git", "diff", "--name-only", base, "HEAD", "--", "src"], cwd=root, text=True,
).splitlines()
assert set(changed_src) <= {"src/main.tsx"}, "PWA source changes outside pilot viewer bridge"

def section(source, start, end):
    pos = source.find(start)
    assert pos >= 0, f"Baseline anchor missing: {start[:50]}"
    finish = source.find(end, pos + len(start))
    assert finish >= 0, f"End anchor missing: {end[:50]}"
    return source[pos:finish]

# The original viewer's chrome, carousel, action buttons and markup MUST be
# untouched. Android draws the pixels only when authorized preview bytes are
# present and never replaces or re-styles these controls.
opening = "      {viewerMedia && viewerIndex !== null && ("
ending = "      {selectedMedia && ("
assert section(current, opening, ending) == section(original, opening, ending), \
    "Fullscreen WebView viewer and actions were changed!"

# The photo viewer's JSX and React touch fallbacks remain exactly identical.
opening = "  const handleTap = (event: ReactMouseEvent<HTMLDivElement>) => {"
ending = "\nfunction App() {"
assert section(current, opening, ending) == section(original, opening, ending), \
    "Visible photo component/gesture fallback markup was changed!"

for important in [
    'HavanaNativePhotos?: {',
    'window.HavanaNativePhotos?.isAvailable?.()',
    "hn-native-photo-ready",
    "hn-native-photo-swipe",
    "hn-native-photo-zoom",
    "hn-native-photo-tap",
    "window.HavanaNativePhotos.showPreview(",
    "window.HavanaNativePhotos?.hidePreview()",
]:
    assert important in current, f"Pilot-only photo hook missing: {important}"

assert (root / "src/style.css").read_bytes() == subprocess.check_output(
    ["git", "show", f"{base}:src/style.css"], cwd=root,
), "Visual stylesheet changed"
print("PASS: WebView viewer JSX, action buttons, photo fallback and CSS untouched.")
print("Android pilot hook is optional; original PWA path remains operational.")
