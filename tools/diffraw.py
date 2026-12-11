"""교정본(data/subs)과 원본 자동자막(tools/raw)의 단어 차이 목록 → 영상 대조가 필요한 지점
사용: python3 tools/diffraw.py vid... (출력: tools/check/<vid>.json)"""
import json, os, sys, difflib
sys.path.insert(0, os.path.dirname(__file__))
from realign import toks, raw_words, APP
os.makedirs(f"{APP}/tools/check", exist_ok=True)
tot = 0
for vid in sys.argv[1:]:
    W, _ = raw_words(vid)
    S = json.load(open(f"{APP}/data/subs/{vid}.json"))["sentences"]
    F = [(t, k) for k, s in enumerate(S) for t in toks(s["en"])]
    sm = difflib.SequenceMatcher(None, [w[0] for w in W], [f[0] for f in F], autojunk=False)
    out = []
    for op, a1, a2, b1, b2 in sm.get_opcodes():
        if op == "equal": continue
        ra = " ".join(w[0] for w in W[a1:a2]); fb = " ".join(f[0] for f in F[b1:b2])
        t = W[a1][1] if a1 < len(W) else W[-1][2]
        k = F[b1][1] if b1 < len(F) else F[-1][1]
        out.append({"t": round(t, 2), "i": k, "op": op, "raw": ra, "fix": fb})
    json.dump(out, open(f"{APP}/tools/check/{vid}.json", "w"), ensure_ascii=False, indent=1)
    tot += len(out); print(vid, len(out))
print("합계", tot)
