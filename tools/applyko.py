"""tools/fix/<vid>.en.txt + tools/ko/<vid>.txt → tools/fix/<vid>.txt
ko 파일 한 줄: 번호|한국어   또는   번호|고친 영어 ||| 한국어   (번호|- 는 삭제)"""
import sys, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for v in sys.argv[1:]:
    E = open(f"{ROOT}/tools/fix/{v}.en.txt").read().split("\n"); K = {}
    for ln in open(f"{ROOT}/tools/ko/{v}.txt"):
        if ln.strip():
            n, t = ln.rstrip("\n").split("|", 1)
            assert int(n) not in K, (v, n); K[int(n)] = t.strip()
    miss = [i for i in range(len(E)) if i not in K]; extra = [i for i in K if i >= len(E)]
    print(v, "항목", len(E), "빠짐", miss, "초과", extra)
    if miss or extra: continue
    rows = []
    for i, e in enumerate(E):
        if K[i] == "-": continue
        rows += [x.strip() for x in K[i].split("@@")] if "|||" in K[i] else [f"{e} ||| {K[i]}"]   # @@ = 한 항목을 여러 줄로
    open(f"{ROOT}/tools/fix/{v}.txt", "w").write("\n".join(rows) + "\n")
