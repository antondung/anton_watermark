"""Extract the two supplied 2027 schedules, read-only. Run before the initial Node start."""
import json
import os
import zipfile
from datetime import datetime
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent
FULL = ROOT / "Thanh-ca-phung-vu-2027-Ha-Noi.xlsx"
EXTRA = ROOT / "Thanh-ca-2027-Ha-Noi-co-sheet-Chua-nhat-va-le.xlsx"
DEST = Path(os.environ.get("PARISH_DATA_DIR", ROOT / "parish-data")) / "calendar-2027.json"


def read_sheet(book, number):
    # Both supplied files use inline strings, with a separate cell style for each grade in sheet 2.
    with zipfile.ZipFile(book) as archive:
        xml = ET.fromstring(archive.read(f"xl/worksheets/sheet{number}.xml"))
    rows = []
    for i, row in enumerate(xml.findall(".//{*}sheetData/{*}row"), 1):
        cells = row.findall("{*}c")
        if [c.get("r") for c in cells] != [f"{col}{i}" for col in "ABCDEFG"] or any(
            c.get("t") != "str" or c.find("{*}f") is not None for c in cells
        ):
            raise ValueError(f"Unexpected layout at {book.name}, sheet {number}, row {i}")
        rows.append(([c.findtext("{*}v") for c in cells], cells[0].get("s")))
    if rows[0][0] != ["Lễ - Ngày", "Nhập lễ", "Đáp ca", "Alleluia", "Dâng lễ", "Hiệp lễ", "Kết lễ"]:
        raise ValueError("Unexpected headers")
    return rows[1:]


def extract():
    full = [row for row, style in read_sheet(FULL, 1)]
    if full != [row for row, style in read_sheet(EXTRA, 1)] or len(full) != 497:
        raise ValueError("The full schedules must agree on all 497 rows.")
    selected = read_sheet(EXTRA, 2)
    grades = {row[0]: style for row, style in selected}
    if len(grades) != 100 or any(row not in full for row, style in selected):
        raise ValueError("The special schedule no longer matches the full schedule.")
    # Style codes verified in this particular workbook, including vigil and optional rows.
    if {code: list(grades.values()).count(code) for code in set(grades.values())} != {"73": 20, "76": 56, "82": 24}:
        raise ValueError("Recheck the grade styles in the supplied workbook.")
    result = []
    for n, row in enumerate(full, 2):
        label, *songs = row
        header, title = label.split("\n", 1)
        day = datetime.strptime(header[:10], "%d/%m/%Y").date()
        if day.year != 2027 or (day.weekday() == 6) != (grades.get(label) == "76"):
            raise ValueError(f"Invalid date or Sunday at row {n}")
        result.append(dict(kind="mass", id=f"hn-2027-{n}", version=1, date=day.isoformat(),
                           title=title.split("\n")[0], note="\n".join(title.split("\n")[1:]),
                           time="", place="", service="", readers="", reader2="", psalm="", prayer="", choir="",
                           songs=songs, solemn=grades.get(label) == "73",
                           sourceRow=n, provisional="*" in header))
    if len({r["date"] for r in result}) != 365 or len({r[0] for r in full}) != len(full):
        raise ValueError("Missing dates or repeated labels")
    return result


if __name__ == "__main__":
    rows = extract()
    DEST.parent.mkdir(exist_ok=True, parents=True)
    tmp = DEST.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(DEST)
    print("2027: 497 rows, 365 dates, 56 Sunday entries, 20 solemnity entries including vigils.")
