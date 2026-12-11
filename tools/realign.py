# -*- coding: utf-8 -*-
"""자막을 문장 단위로 다시 맞추기

  python3 tools/realign.py dump <vid>...   원본 자막(tools/raw/<vid>.json)을 읽기 좋은 글로 출력
  python3 tools/realign.py apply <vid>...  tools/fix/<vid>.txt 를 원본 시간에 맞춰 data/subs/<vid>.json 으로 저장

fix 파일 형식: 한 줄에 한 항목  "영어 문장 ||| 한국어 번역"
- 영어는 교정·문장부호를 넣은 실제 발화, 한 항목은 한두 문장(대략 25단어 이하).
- 단어 순서는 원본 자막과 같아야 시간이 맞는다 (difflib으로 단어를 맞춘다).
"""
import json, os, re, sys, difflib

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NORM = re.compile(r"[^a-z0-9']+")


def toks(text):
    out = []
    for w in text.replace("’", "'").split():
        n = NORM.sub("", w.lower()).strip("'")
        if n:
            out.append(n)
    return out


def raw_words(vid):
    d = json.load(open(f"{APP}/tools/raw/{vid}.json", encoding="utf-8"))
    sn = [x for x in d["snips"] if x["t"].strip() and not re.fullmatch(r"\[[^\]]*\]", x["t"].strip())]
    W = []  # (token, start, end)
    for k, x in enumerate(sn):
        s, dur = x["s"], x["d"]
        nxt = sn[k + 1]["s"] if k + 1 < len(sn) else s + dur
        end = min(s + dur, nxt) if nxt > s else s + dur
        ts = toks(re.sub(r"\[[^\]]*\]", " ", x["t"]))
        n = len(ts)
        for j, t in enumerate(ts):
            W.append((t, s + (end - s) * j / max(n, 1), s + (end - s) * (j + 1) / max(n, 1)))
    return W, sn


def dump(vid):
    W, sn = raw_words(vid)
    print(f"##### {vid}  ({len(W)} words)")
    line, last = [], -99
    for x in sn:
        t = re.sub(r"\s+", " ", x["t"]).strip()
        if x["s"] - last >= 20:
            print(" ".join(line)); line = [f"[{int(x['s'])//60}:{int(x['s'])%60:02d}]"]; last = x["s"]
        line.append(t)
    print(" ".join(line))


def apply(vid):
    W, _ = raw_words(vid)
    rows = []
    for ln in open(f"{APP}/tools/fix/{vid}.txt", encoding="utf-8"):
        ln = ln.strip()
        if not ln or ln.startswith("#"):
            continue
        en, ko = [p.strip() for p in ln.split("|||")]
        rows.append((en, ko))
    F, owner = [], []
    for r, (en, _) in enumerate(rows):
        for t in toks(en):
            F.append(t); owner.append(r)
    sm = difflib.SequenceMatcher(None, [w[0] for w in W], F, autojunk=False)
    m = {}  # fix token idx -> raw idx
    for a, b, size in sm.get_matching_blocks():
        for k in range(size):
            m[b + k] = a + k
    first, last = [None] * len(rows), [None] * len(rows)
    for fi, r in enumerate(owner):
        if fi in m:
            if first[r] is None: first[r] = m[fi]
            last[r] = m[fi]
    matched = len(m) / max(len(F), 1)
    # 맞춘 단어가 없는 항목은 앞뒤 사이로 채운다
    S = []
    for r, (en, ko) in enumerate(rows):
        if first[r] is not None:
            s, e = W[first[r]][1], W[last[r]][2]
        else:
            s = e = None
        S.append({"s": s, "e": e, "en": en, "ko": ko})
    for i, x in enumerate(S):
        if x["s"] is None:
            prev = next((S[j]["e"] for j in range(i - 1, -1, -1) if S[j]["e"] is not None), 0)
            nxt = next((S[j]["s"] for j in range(i + 1, len(S)) if S[j]["s"] is not None), prev + 2)
            x["s"], x["e"] = prev, max(nxt, prev + 0.5)
    for i, x in enumerate(S):
        if i + 1 < len(S):
            x["e"] = max(min(x["e"], S[i + 1]["s"]), x["s"] + 0.3)
        x["s"], x["e"] = round(x["s"], 2), round(x["e"], 2)
    # 순서가 꼬인 곳 확인
    bad = sum(1 for i in range(1, len(S)) if S[i]["s"] < S[i - 1]["s"])
    p = f"{APP}/data/subs/{vid}.json"
    d = json.load(open(p, encoding="utf-8"))
    d["sentences"] = S
    d["koSource"] = "claude"
    d["enFixed"] = True
    json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    # courses.json 의 문장 수 갱신
    cp = f"{APP}/data/courses.json"
    db = json.load(open(cp, encoding="utf-8"))
    for c in db["courses"]:
        for l in c["lessons"]:
            if l["videoId"] == vid:
                l["sentences"] = len(S); l["ko"] = "claude"
    json.dump(db, open(cp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    raw_cov = len(set(m.values())) / max(len(W), 1)
    print(f"✓ {vid}: {len(S)}문장, 교정본 단어 {matched:.0%} 일치, 원본 단어 {raw_cov:.0%} 사용, 순서 꼬임 {bad}")


if __name__ == "__main__":
    cmd, vids = sys.argv[1], sys.argv[2:]
    for v in vids:
        (dump if cmd == "dump" else apply)(v)
