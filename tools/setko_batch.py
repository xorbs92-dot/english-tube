# -*- coding: utf-8 -*-
"""한글 번역 일괄 입력: python tools/setko_batch.py <batch.json>
batch.json = { "<videoId>": ["0번 문장 번역", "1번 ...", ...] }   (문장 수가 같아야 함)
          또는 { "<videoId>": {"12": "빠진 줄만 번역", ...} }      (번호 지정, 빈 줄 채우기)
"""
import json, os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
batch = json.load(open(sys.argv[1], encoding="utf-8"))
db = json.load(open(f"{APP}/data/courses.json", encoding="utf-8"))
for vid, tr in batch.items():
    p = f"{APP}/data/subs/{vid}.json"
    d = json.load(open(p, encoding="utf-8"))
    S = d["sentences"]
    if isinstance(tr, list):
        if len(tr) != len(S):
            print(f"!! {vid}: 문장 {len(S)}개인데 번역 {len(tr)}개 — 건너뜀"); continue
        for s, t in zip(S, tr): s["ko"] = t
    else:
        for i, t in tr.items(): S[int(i)]["ko"] = t
    if d.get("koSource") in (None, "none"): d["koSource"] = "claude"
    json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    left = sum(1 for s in S if not s.get("ko"))
    print(f"✓ {vid}: {len(S)}문장, 빈 줄 {left}")
# 코스 목록의 한글 표시도 맞춘다
for c in db["courses"]:
    if c.get("type") == "song": continue
    for l in c["lessons"]:
        sp = f"{APP}/data/subs/{l['videoId']}.json"
        if os.path.exists(sp) and l.get("ko") == "none":
            S = json.load(open(sp, encoding="utf-8"))["sentences"]
            if all(s.get("ko") for s in S): l["ko"] = "claude"
json.dump(db, open(f"{APP}/data/courses.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
