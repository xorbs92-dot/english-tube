"""구두점이 있는 원본 자막(tools/raw)을 문장으로 나눠 tools/fix/<vid>.en.txt 로 저장 (한 줄 = 한 항목)
사용: python3 tools/autosplit.py vid..."""
import json, re, sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def split(vid):
    d = json.load(open(f"{ROOT}/tools/raw/{vid}.json"))
    t = " ".join(x["t"] for x in d["snips"]).replace("\n", " ").replace("\xa0", " ")
    t = re.sub(r"\[[^\]]*\]|>>", " ", t); t = re.sub(r"\s+", " ", t).strip()
    parts = re.findall(r".+?(?:[.?!]+(?=\s|$)|$)", t)
    out = []
    for p in (x.strip() for x in parts if x.strip()):
        n = len(p.split())
        if out and len(out[-1].split()) + n <= 13 and (n <= 4 or len(out[-1].split()) <= 4): out[-1] += " " + p
        elif n > 30:
            cur = []
            for seg in re.split(r"(?<=,) ", p):
                if cur and len(" ".join(cur).split()) + len(seg.split()) > 24: out.append(" ".join(cur)); cur = []
                cur.append(seg)
            out.append(" ".join(cur))
        else: out.append(p)
    return out
if __name__ == "__main__":
    for v in sys.argv[1:]:
        o = split(v); open(f"{ROOT}/tools/fix/{v}.en.txt", "w").write("\n".join(o)); print(v, len(o), "최장", max(len(x.split()) for x in o))
