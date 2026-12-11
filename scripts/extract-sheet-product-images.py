#!/usr/bin/env python3
"""Extract product images anchored to inventory rows and normalize them for upload."""

from __future__ import annotations

import io
import json
import re
import sys
from pathlib import Path

import openpyxl
from PIL import Image, ImageOps


CODE = re.compile(r"^[A-Z]{2}-[A-Z]{2,3}-[0-9]{3,}$")
MAX_BYTES = 1024 * 1024


def encode_webp(raw: bytes) -> bytes:
    with Image.open(io.BytesIO(raw)) as source:
        image = ImageOps.exif_transpose(source)
        if image.mode not in ("RGB", "RGBA"):
            image = image.convert("RGBA" if "transparency" in image.info else "RGB")

        max_dimension = 1800
        if max(image.size) > max_dimension:
            image.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

        for quality in (88, 82, 76, 70, 64, 58, 52):
            output = io.BytesIO()
            image.save(output, format="WEBP", quality=quality, method=6)
            data = output.getvalue()
            if len(data) <= MAX_BYTES:
                return data

        while max(image.size) > 600:
            image.thumbnail((int(image.width * 0.85), int(image.height * 0.85)), Image.Resampling.LANCZOS)
            output = io.BytesIO()
            image.save(output, format="WEBP", quality=52, method=6)
            data = output.getvalue()
            if len(data) <= MAX_BYTES:
                return data

    raise ValueError("could not compress image below 1 MB")


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("usage: extract-sheet-product-images.py SOURCE.xlsx OUTPUT_DIR MANIFEST.json")

    source = Path(sys.argv[1])
    output_dir = Path(sys.argv[2])
    manifest_path = Path(sys.argv[3])
    output_dir.mkdir(parents=True, exist_ok=True)

    workbook = openpyxl.load_workbook(source, read_only=False, data_only=True)
    sheet = workbook["คลังชุด (2)"]
    records = []
    seen_codes = set()

    for image in sheet._images:
        row = image.anchor._from.row + 1
        code = str(sheet.cell(row, 1).value or "").strip().upper()
        if not CODE.fullmatch(code):
            continue
        if code in seen_codes:
            raise ValueError(f"multiple sheet images found for {code}")
        seen_codes.add(code)

        data = encode_webp(image._data())
        output_path = output_dir / f"{code}.webp"
        output_path.write_bytes(data)
        records.append(
            {
                "product_code": code,
                "product_name": str(sheet.cell(row, 6).value or "").strip(),
                "source_row": row,
                "file": str(output_path.resolve()),
                "content_type": "image/webp",
                "bytes": len(data),
            }
        )

    records.sort(key=lambda item: item["product_code"])
    manifest_path.write_text(
        json.dumps({"images": records}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps({"images": len(records), "max_bytes": max(item["bytes"] for item in records)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
