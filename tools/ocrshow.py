"""화면 자막 구간 보기: python3 tools/ocrshow.py [--fast] <ocr폴더> vid 시작초 끝초"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ocrcheck as O
a = sys.argv[1:]
if a[0] == "--all": O.MIND = 0.5; a = a[1:]
if a[0] == "--fast": O.FPS, O.MIND, O.CAPS, O.SIM = 4, 0.25, False, 0.9; a = a[1:]
d, vid, t0, t1 = a[0], a[1], float(a[2]), float(a[3])
for e in O.events(f"{d}/{vid}.jsonl"):
    if t0 <= e[0] <= t1: print(f"{int(e[0])//60}:{e[0]%60:04.1f}  {e[2]}")
