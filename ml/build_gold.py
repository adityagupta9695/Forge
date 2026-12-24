"""Official human translations: California State Board of Pharmacy, 16 CCR 1707.5.

Source PDFs: https://pharmacy.ca.gov/publications/translations.shtml
Transcribed from the published tables (the Vietnamese PDF has a damaged text layer, so it was
typed from the rendered page). Used for testing only. No training row shares a schedule with these.
"""
import json
from pathlib import Path

P = [("bedtime",), ("morning",), ("morning", "bedtime"), ("morning", "noon", "evening"), ("morning", "noon", "bedtime")]
EN = {
    0: "Take {n} at bedtime",
    1: "Take {n} in the morning",
    2: "Take {n} in the morning and {n} at bedtime",
    3: "Take {n} in the morning, {n} at noon and {n} in the evening",
    4: "Take {n} in the morning, {n} at noon and {n} at bedtime",
}
T = {
    "es": ({1: "1 pastilla", 2: "2 pastillas", 3: "3 pastillas"}, [
        "Tome {n} a la hora de acostarse", "Tome {n} por la mañana",
        "Tome {n} por la mañana y Tome {n} a la hora de acostarse",
        "Tome {n} por la mañana, {n} al mediodía y {n} al atardecer",
        "Tome {n} por la mañana, {n} al mediodía, {n} a la hora de acostarse"]),
    "zh": ({1: "一粒藥丸", 2: "兩粒藥丸", 3: "三粒藥丸"}, [
        "睡前服{n}", "早上服{n}", "早上服{n}和睡前服{n}",
        "早上服{n}中午服{n}和傍晚服{n}", "早上服{n}中午服{n}和睡前服{n}"]),
    "ko": ({1: "1 알", 2: "2 알", 3: "3 알"}, [
        "취침 전 {n}을 복용하십시오", "아침에 {n}을 복용하십시오",
        "아침에 {n} , 취침 전 {n}씩 복용하십시오",
        "아침에 {n} , 정오에 {n} , 저녁에 {n}씩 복용하십시오",
        "아침에 {n} , 정오에 {n} , 취침 전 {n}씩 복용하십시오"]),
    "ru": ({1: "1 таблетке", 2: "2 таблетки", 3: "3 таблетки"}, [
        "Принимать по {n} перед сном", "Принимать по {n} утром",
        "Принимать по {n} утром и по {n} перед сном",
        "Принимать по {n} утром, по {n} в полдень и по {n} вечером",
        "Принимать по {n} утром, по {n} в полдень, по {n} перед сном"]),
    "vi": ({1: "1 viên", 2: "2 viên", 3: "3 viên"}, [
        "Uống {n} trước khi đi ngủ", "Uống {n} vào buổi sáng",
        "Uống {n} vào buổi sáng và {n} trước khi đi ngủ",
        "Uống {n} vào buổi sáng, {n} vào buổi trưa, và {n} vào buổi tối",
        "Uống {n} vào buổi sáng, {n} vào buổi trưa, và {n} trước khi đi ngủ"]),
    # The published Farsi table stops after 13 rows.
    "fa": ({1: "1 قرص", 2: "2 قرص", 3: "3 قرص"}, [
        "وقت خواب {n} مصرف کنید", "صبح‌ها {n} مصرف کنید", "{n} صبح و {n} وقت خواب مصرف کنید",
        "{n} صبح، {n} ظهر و {n} شب مصرف کنید", "{n} صبح، {n} ظهر و {n} وقت خواب مصرف کنید"]),
}

rows = []
for lang, (num, forms) in T.items():
    for i, form in enumerate(forms):
        for n in (1, 2, 3):
            if lang == "fa" and i == 4 and n > 1:
                continue
            spec = {"amount": str(n), "unit": "pill", **{t: str(n) for t in P[i]}}
            rows.append({"id": f"ca-{lang}-{i}{n}", "lang": lang, "direction": f"{i}{n}",
                         "english": EN[i].format(n=f"{n} pill{'s' if n > 1 else ''}"),
                         "text": form.format(n=num[n]), "spec": spec})
out = Path(__file__).resolve().parents[1] / "data" / "gold_ca_board.json"
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(rows), "gold directions")
