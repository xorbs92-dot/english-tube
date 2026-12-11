"""교정된 자막에 맞춰 data/vocab/<vid>.json 의 문장 번호 i 다시 연결.
사용: python3 tools/relink_vocab.py vid1 vid2 ..."""
import json, re, sys
tok = lambda s: set(re.findall(r"[a-z0-9']+", s.lower()))
for vid in sys.argv[1:]:
    vp = f"data/vocab/{vid}.json"
    try: V = json.load(open(vp))
    except FileNotFoundError: print("  - 단어장 없음", vid); continue
    S = json.load(open(f"data/subs/{vid}.json"))["sentences"]
    miss = 0
    for w in V["words"]:
        rx = re.compile(w.get("find") or re.escape(w["w"]), re.I)
        cand = [k for k, s in enumerate(S) if rx.search(s["en"])]
        if not cand: miss += 1; w.pop("i", None); print(f"  !! {vid}: '{w['w']}' 못 찾음"); continue
        ex = tok(w.get("ex", [""])[0])
        w["i"] = max(cand, key=lambda k: (len(ex & tok(S[k]["en"])), -k))
    V["words"].sort(key=lambda w: w.get("i", 10**6))
    json.dump(V, open(vp, "w"), ensure_ascii=False, indent=1)
    print(f"✓ {vid}: {len(V['words'])}단어, 못 찾음 {miss}")
