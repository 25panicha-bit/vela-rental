#!/usr/bin/env python3
"""Build a normalized product import file from the owner's inventory workbook."""

from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

import openpyxl


CODE = re.compile(r"^[A-Z]{2}-[A-Z]{2,3}-[0-9]{3,}$")


def clean(value: object) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def name_key(value: object) -> str:
    text = unicodedata.normalize("NFKD", clean(value)).casefold()
    return re.sub(r"[^a-z0-9ก-๙]+", "", text)


def price_rows(workbook: openpyxl.Workbook) -> list[dict]:
    sheet = workbook["ตั้งราคาเช่า"]
    sheet.reset_dimensions()
    rows: list[dict] = []
    for row_number, row in enumerate(sheet.iter_rows(values_only=True), 1):
        cells = list(row[:10]) + [None] * 10
        code = clean(cells[0]).upper()
        if not CODE.fullmatch(code):
            continue
        rows.append(
            {
                "row": row_number,
                "product_code": code,
                "product_name": clean(cells[1]),
                "brand": clean(cells[2]),
                "cost_price": cells[4],
                "rental_1_day": cells[6],
                "rental_3_day": cells[7],
                "rental_5_day": cells[8],
            }
        )
    return rows


def inventory_rows(workbook: openpyxl.Workbook) -> list[dict]:
    sheet = workbook["คลังชุด (2)"]
    sheet.reset_dimensions()
    rows: list[dict] = []
    for row_number, row in enumerate(sheet.iter_rows(values_only=True), 1):
        cells = list(row[:20]) + [None] * 20
        code = clean(cells[0]).upper()
        if not CODE.fullmatch(code):
            continue
        rows.append(
            {
                "row": row_number,
                "product_code": code,
                "brand": clean(cells[3]),
                "product_name": clean(cells[5]),
                "size": clean(cells[6]),
                "colour": clean(cells[7]),
                "cost_price": cells[8],
                "security_value": cells[12],
                "condition": clean(cells[13]),
            }
        )
    return rows


def best_price(product: dict, prices: list[dict]) -> tuple[dict | None, str]:
    product_name = name_key(product["product_name"])
    exact_names = [row for row in prices if product_name and name_key(row["product_name"]) == product_name]
    if len(exact_names) == 1:
        return exact_names[0], "name"

    contains = [
        row
        for row in prices
        if product_name
        and name_key(row["product_name"])
        and (product_name in name_key(row["product_name"]) or name_key(row["product_name"]) in product_name)
    ]
    if len(contains) == 1:
        return contains[0], "name_fuzzy"

    by_code = next((row for row in prices if row["product_code"] == product["product_code"]), None)
    return by_code, "code" if by_code else "missing"


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: prepare-inventory-import.py SOURCE.xlsx OUTPUT.json")
    source = Path(sys.argv[1])
    output = Path(sys.argv[2])
    workbook = openpyxl.load_workbook(source, read_only=True, data_only=True)
    prices = price_rows(workbook)
    inventory = inventory_rows(workbook)

    products: list[dict] = []
    issues: list[dict] = []
    inventory_codes = {row["product_code"] for row in inventory}

    for row in inventory:
        price, matched_by = best_price(row, prices)
        if not price or any(price[key] is None for key in ("rental_1_day", "rental_3_day", "rental_5_day")):
            issues.append({"product_code": row["product_code"], "issue": "missing rental price"})
            continue
        code_parts = row["product_code"].split("-")
        cost = price["cost_price"] if price["cost_price"] is not None else row["cost_price"]
        products.append(
            {
                "product_code": row["product_code"],
                "brand_country": code_parts[0],
                "category": code_parts[1],
                "product_name": row["product_name"],
                "brand": row["brand"],
                "size": row["size"] or "Not specified",
                "colour": row["colour"] or "Not specified",
                "measurements": "",
                "description": "",
                "condition": row["condition"] or "Good",
                "rental_1_day": float(price["rental_1_day"]),
                "rental_3_day": float(price["rental_3_day"]),
                "rental_5_day": float(price["rental_5_day"]),
                "buffer_days": None,
                "status": "active",
                "cost_price": float(cost) if cost is not None else None,
                "security_value": float(row["security_value"] or cost) if (row["security_value"] or cost) is not None else None,
                "source_inventory_row": row["row"],
                "source_price_row": price["row"],
                "price_matched_by": matched_by,
            }
        )

    # A pricing-only SKU is still a product in the supplied workbook. Preserve it with explicit unknown fields.
    for price in prices:
        if price["product_code"] in inventory_codes:
            continue
        code_parts = price["product_code"].split("-")
        products.append(
            {
                "product_code": price["product_code"],
                "brand_country": code_parts[0],
                "category": code_parts[1],
                "product_name": price["product_name"] or "Unnamed product",
                "brand": price["brand"] or ("Zara" if "ZARA" in price["product_name"].upper() else ""),
                "size": "Not specified",
                "colour": "Not specified",
                "measurements": "",
                "description": "",
                "condition": "Good",
                "rental_1_day": float(price["rental_1_day"]),
                "rental_3_day": float(price["rental_3_day"]),
                "rental_5_day": float(price["rental_5_day"]),
                "buffer_days": None,
                "status": "active",
                "cost_price": float(price["cost_price"]) if price["cost_price"] is not None else None,
                "security_value": float(price["cost_price"]) if price["cost_price"] is not None else None,
                "source_inventory_row": None,
                "source_price_row": price["row"],
                "price_matched_by": "pricing_only",
            }
        )

    products.sort(key=lambda item: item["product_code"])
    output.write_text(json.dumps({"products": products, "issues": issues}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"products": len(products), "issues": issues}, ensure_ascii=False))


if __name__ == "__main__":
    main()
