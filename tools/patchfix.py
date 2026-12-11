"""tools/fix/<vid>.txt 에 교정 적용 후 다시 맞추기.
patch 파일 형식(한 줄): vid ||| 바꿀 글자 ||| 새 글자   (바꿀 글자는 fix 파일에서 딱 한 번 나와야 함)
사용: python3 tools/patchfix.py patch.txt"""
import sys, subprocess, collections, os
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = collections.defaultdict(list)
for ln in open(sys.argv[1], encoding="utf-8"):
    if ln.strip() and not ln.startswith("#"):
        v, a, b = [x.strip() for x in ln.rstrip("\n").split("|||")]
        P[v].append((a, b))
bad = 0
for v, L in P.items():
    f = f"{APP}/tools/fix/{v}.txt"; s = open(f, encoding="utf-8").read()
    for a, b in L:
        n = s.count(a)
        if n != 1: print(f"!! {v}: '{a}' {n}번 나옴 — 건너뜀"); bad += 1; continue
        s = s.replace(a, b)
    open(f, "w", encoding="utf-8").write(s)
    subprocess.run([sys.executable, f"{APP}/tools/realign.py", "apply", v])
print("실패", bad)
