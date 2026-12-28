#!/usr/bin/env python3
"""Rewrite the unsigned APK so every ZIP name uses forward slashes.

Problem on Windows:
aapt2 writes entries added through `-A assets` with backslashes in their
*local file headers* (assets\\www\\index.html), while the central directory uses
forward slashes. Python's zipfile and most desktop unzip tools only look at the
central directory, so the mismatch is easy to miss. Android's AssetManager,
however, lists assets from the local headers, so `getAssets().open("www/index.html")`
fails and the WebView shows "Not found".

Rewriting the archive through Python's zipfile regenerates both the local file
headers and the central directory from the forward-slash names, fixing the
asset lookup.
"""
import os
import re
import sys
import zipfile


def rewrite(apk_path: str) -> int:
    temp_path = apk_path + ".fixed"
    count = 0
    with zipfile.ZipFile(apk_path, "r") as source, zipfile.ZipFile(temp_path, "w") as target:
        for info in source.infolist():
            name = info.filename.replace("\\", "/")
            data = source.read(info.filename)
            new_info = zipfile.ZipInfo(name, date_time=info.date_time)
            new_info.compress_type = info.compress_type
            new_info.external_attr = info.external_attr
            new_info.internal_attr = info.internal_attr
            new_info.create_system = info.create_system
            target.writestr(new_info, data)
            count += 1
    os.replace(temp_path, apk_path)
    return count


def verify(apk_path: str) -> None:
    with open(apk_path, "rb") as handle:
        raw = handle.read()
    bad_assets = len(re.findall(rb"assets[/\\]www\\", raw))
    if bad_assets:
        raise RuntimeError(f"Found {bad_assets} backslash asset path(s) after rewriting {apk_path}")
    with zipfile.ZipFile(apk_path, "r") as archive:
        names = archive.namelist()
        bad_names = [name for name in names if "\\" in name]
        if bad_names:
            raise RuntimeError(f"Backslash entry names remain in central directory: {bad_names[:5]}")
        if "assets/www/index.html" not in names:
            raise RuntimeError("assets/www/index.html is missing from the rewritten APK")


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: fix_apk_asset_paths.py <unsigned-apk>", file=sys.stderr)
        return 2
    apk_path = sys.argv[1]
    count = rewrite(apk_path)
    verify(apk_path)
    print(f"Rewrote {count} ZIP entries with forward-slash names; asset headers verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
