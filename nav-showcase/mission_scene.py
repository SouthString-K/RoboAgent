"""Resolve delivery instructions against the people in the project's semantic map."""
from functools import lru_cache
from pathlib import Path
import re

import yaml

MAP = Path(__file__).resolve().parents[1] / "Agent_system/configs/semantic_map.yaml"
PROFILES = {
    "m_medical_01": ("doctor", "医生", "Doctor"),
    "f_business_02": ("woman", "女士", "Woman"),
    "m_construction_03": (None, "工人", "Worker"),
}
REGIONS = {
    "household_furniture_area": r"家具区|家具区域|家居区|家居区域|沙发区|客厅|furniture|living room",
    "large_office_area": r"办公区|办公室|office",
}
RECIPIENT_TERMS = {
    "doctor": r"医生|大夫|医师|白大褂|\b(?:doctor|physician|medic)\b|white coat",
    "woman": r"女士|女性|女人|女生|女孩子|姑娘|小姐姐|女的|阿姨|\b(?:woman|lady|female)\b",
    "worker": r"工人|工友|施工人员|\bworker\b",
}
POSTURES = {
    "seated": r"坐|\b(?:seated|sitting)\b|on the sofa",
    "standing": r"站着|站在|站立|\bstanding\b",
}


@lru_cache(maxsize=1)
def scene():
    with MAP.open(encoding="utf-8") as f:
        config = yaml.safe_load(f)
    people = []
    for person in config["scene_people"]:
        recipient, zh, en = PROFILES[person["character"]]
        people.append({
            "id": person["name"], "recipient": recipient, "label": {"zh": zh, "en": en},
            "region": person["region"], "posture": person["posture"],
            "xy": person["pos"][:2], "z": person["pos"][2], "yaw": person["yaw"],
        })
    return {
        "people": people, "pickup": {"xy": [-14.78, -.095]},
        "spawn": {"xy": [-13.45, 2.20]}, "obstacles": [{"xy": [-6.5, .15], "size": [.52, .52]}],
    }


def person_for(recipient):
    return next(p for p in scene()["people"] if p["recipient"] == recipient)


def match_terms(patterns, text):
    return {key for key, pattern in patterns.items() if re.search(pattern, text, re.I)}


def ground_recipient(text):
    if re.search(r"不要|别给|别送|取消|停止|do not|don.t|cancel|stop", text, re.I):
        return None, "instruction"
    if not re.search(r"水|瓶|\b(?:water|bottle)\b", text, re.I) or re.search(
        r"垃圾|回收桶|倒水|浇水|马克杯|咖啡|可乐|纸杯|\b(?:trash|bin|mug|coffee|pour|soda)\b", text, re.I
    ):
        return None, "object"
    if not re.search(r"递|给|送|带|拿|交|放到|bring|deliver|hand|pass|give|take|fetch", text, re.I):
        return None, "instruction"

    # Source and destination may name different regions in one sentence.
    destination = re.split(r"给|送至|递到|递至|送到|送往|交到|送去|带去|拿去|带到|放到|\bto\s+", text, flags=re.I)[-1]
    roles = match_terms(RECIPIENT_TERMS, destination)
    regions = match_terms(REGIONS, destination)
    postures = match_terms(POSTURES, destination)
    if any(len(matches) > 1 for matches in (roles, regions, postures)):
        return None, "recipient"
    matches = [
        p for p in scene()["people"]
        if (not roles or (p["recipient"] or "worker") in roles)
        and (not regions or p["region"] in regions)
        and (not postures or p["posture"] in postures)
    ]
    if not matches:
        return None, "no_match"
    if len(matches) != 1:
        return None, "recipient"
    if not matches[0]["recipient"]:
        return None, "unsupported_person"
    return matches[0]["recipient"], None
