"""영상 화면 자막(OCR 결과)과 스크립트(data/subs) 대조.
사용: python3 tools/ocrcheck.py <ocr폴더> vid...  → tools/check/<vid>.ocr.txt 와 요약 출력"""
import json, os, re, sys, difflib, collections
sys.path.insert(0, os.path.dirname(__file__))
from realign import toks, APP
EQ = {"gonna": "going to", "wanna": "want to", "gotta": "got to", "kinda": "kind of", "y'know": "you know", "ya": "you",
      "'cause": "because", "cause": "because", "cuz": "because", "ok": "okay", "i'm": "i am", "we're": "we are", "you're": "you are",
      "they're": "they are", "it's": "it is", "that's": "that is", "there's": "there is", "what's": "what is", "don't": "do not",
      "can't": "can not", "cannot": "can not", "i've": "i have", "we've": "we have", "i'll": "i will", "i'd": "i would", "he's": "he is",
      "she's": "she is", "isn't": "is not", "doesn't": "does not", "didn't": "did not", "won't": "will not", "let's": "let us"}
def ntoks(t): return [y for x in toks(t) for y in EQ.get(x, x).split()]
FILL = {"um", "uh", "like", "you", "know", "so", "and", "oh", "yeah", "the", "a", "i", "is", "it's", "it", "mm", "hmm"}

FPS, MIND, CAPS, SIM, BAND = 2, 1.0, True, 0.75, None
def events(path):
    rows = [json.loads(l) for l in open(path)]
    cnt = collections.Counter()
    for r in rows:
        for t in {x[0].strip() for x in r["l"]}: cnt[t] += 1
    static = {t for t, c in cnt.items() if c > len(rows) * 0.15}
    logo = {w for t in static for w in toks(t)}
    def is_logo(x):
        tx = x[0].strip(); tk = toks(tx)
        if set(tk) <= logo: return True
        if any(difflib.SequenceMatcher(None, tx.lower(), st.lower()).ratio() > 0.6 for st in static): return True
        cx = x[1] + x[3] / 2
        return x[2] > 0.75 and (cx < 0.3 or cx > 0.7)   # 위쪽 모서리 로고

    ev = []
    for r in rows:
        t = (int(r["f"][:5]) - 1) / FPS
        L = [x for x in r["l"] if x[5] >= 0.4 and (not BAND or (BAND[0] <= x[2] + x[4] / 2 <= BAND[1] and 0.2 < x[1] + x[3] / 2 < 0.8)) and not is_logo(x) and len(toks(x[0])) > 0
             and not (CAPS and re.fullmatch(r"[A-Z0-9 .&|@#:/-]{1,25}", x[0].strip()))]  # 로고·간판성 대문자 짧은 글 제외
        L.sort(key=lambda x: -x[2])
        txt = " ".join(x[0] for x in L).strip()
        if ev and txt and ev[-1][3] and difflib.SequenceMatcher(None, ev[-1][3][0].lower(), txt.lower()).ratio() > SIM:
            ev[-1][1] = t + 1 / FPS; ev[-1][3].append(txt); continue
        if ev and not txt and not ev[-1][3]: ev[-1][1] = t + 1 / FPS; continue
        ev.append([t, t + 1 / FPS, txt, [txt] if txt else []])
    for e in ev:   # 흔들린 OCR 중 가장 자주 나온(같으면 긴) 글을 대표로
        if e[3]:
            c = collections.Counter(e[3]); e[2] = max(c, key=lambda x: (c[x], len(x)))
    ev = [e[:3] for e in ev]
    return [e for e in ev if e[2] and e[1] - e[0] >= MIND]   # 0.5초짜리는 전환 중 겹친 화면

def stream(ev):
    out = []  # (tok, time)
    prev = []; recent = []
    for t0, t1, txt in ev:
        tk = ntoks(txt)
        key = " ".join(tk)
        if any(difflib.SequenceMatcher(None, key, r).ratio() > 0.8 for r in recent): continue   # 깜빡여 다시 잡힌 같은 자막
        recent = (recent + [key])[-4:]
        # 앞 자막과 겹치는 앞부분(롤업 자막)은 빼기
        k = 0
        for n in range(min(len(prev), len(tk)), 0, -1):
            if prev[-n:] == tk[:n]: k = n; break
        out += [(w, t0) for w in tk[k:]]
        prev = tk
    return out

def fmt(t): return f"{int(t)//60}:{int(t)%60:02d}"

if __name__ == "__main__":
    if sys.argv[1] == "--fast":   # 짧은 대문자 자막(4fps OCR)
        FPS, MIND, CAPS, SIM = 4, 0.25, False, 0.9; sys.argv.pop(1)
    if sys.argv[1].startswith("--band="): BAND = tuple(map(float, sys.argv.pop(1)[7:].split(",")))
    ocrdir = sys.argv[1]
    for vid in sys.argv[2:]:
        p = f"{ocrdir}/{vid}.jsonl"
        if not os.path.exists(p): print(vid, "OCR 없음"); continue
        E = events(p); O = stream(E)
        S = json.load(open(f"{APP}/data/subs/{vid}.json"))["sentences"]
        F = [(w, k) for k, s in enumerate(S) for w in ntoks(s["en"])]
        sm = difflib.SequenceMatcher(None, [f[0] for f in F], [o[0] for o in O], autojunk=False)
        matched = sum(b.size for b in sm.get_matching_blocks())
        rep = []
        for op, a1, a2, b1, b2 in sm.get_opcodes():
            if op == "equal": continue
            sa = [f[0] for f in F[a1:a2]]; ob = [o[0] for o in O[b1:b2]]
            if set(sa) | set(ob) <= FILL: continue
            if "".join(sa) == "".join(ob): continue             # 띄어쓰기만 다름(OCR)
            if op == "delete": continue                         # 화면 자막이 군말·반복을 뺀 경우가 대부분
            if op == "insert" and len([w for w in ob if w not in FILL]) < 2: continue
            if op == "replace" and difflib.SequenceMatcher(None, "".join(sa), "".join(ob)).ratio() > 0.8: continue  # 철자 차이(colour 등)·OCR 오타
            if len(sa) > 25 or len(ob) > 25: continue       # 자막이 없는 구간 등 큰 덩어리는 따로
            k = F[a1][1] if a1 < len(F) else F[-1][1]
            t = O[b1][1] if b1 < len(O) else S[k]["s"]
            ctx = " / ".join(e[2] for e in E if e[1] >= t - 0.5 and e[0] <= t + 1.5)
            rep.append(f"[{k}] {fmt(t)}  스크립트: {' '.join(sa) or '-'}  ||  화면: {' '.join(ob) or '-'}\n      문장: {S[k]['en']}\n      화면: {ctx}")
        cov = matched / max(len(F), 1)
        open(f"{APP}/tools/check/{vid}.ocr.txt", "w").write("\n".join(rep))
        print(f"{vid}: 화면자막 {len(O)}단어, 스크립트 일치 {cov:.0%}, 차이 {len(rep)}곳")
