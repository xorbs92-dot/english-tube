"""원본 자막 조각(시간 포함)을 tools/raw/<vid>.json 으로 저장"""
import json, sys, time, os
from youtube_transcript_api import YouTubeTranscriptApi as A
api = A()
for v in sys.argv[1:]:
    p = f"tools/raw/{v}.json"
    if os.path.exists(p): continue
    try:
        tl = api.list(v)
        try: t = tl.find_manually_created_transcript(["en","en-US","en-GB","en-CA"])
        except Exception: t = tl.find_generated_transcript(["en","en-US","en-GB"])
        sn = [{"s": x.start, "d": x.duration, "t": x.text} for x in t.fetch()]
        json.dump({"gen": t.is_generated, "snips": sn}, open(p, "w"), ensure_ascii=False)
        print(v, "gen" if t.is_generated else "manual", len(sn))
    except Exception as e:
        print(v, "ERR", type(e).__name__)
    time.sleep(1.5)
