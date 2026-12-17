// English Tube — 개인 공부용 유튜브 영어 학습 앱
const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");

// ---------- 저장소 (브라우저 localStorage) ----------
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("et:" + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("et:" + k, JSON.stringify(v)); } catch {} },
};
let progress = store.get("progress", {});   // { videoId: { done, pos } }
let starred = store.get("starred", []);      // [{ vid, i, s, en, ko, title }]
let settings = store.get("settings", { mode: "both", rate: 1, follow: true });
const saveProgress = () => store.set("progress", progress);
const saveStarred = () => store.set("starred", starred);
const saveSettings = () => store.set("settings", settings);

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (sec) => { sec = Math.floor(sec || 0); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`; };

let courses = [];
async function loadCourses() {
  const r = await fetch("data/courses.json", { cache: "no-store" }).catch(() => null);
  courses = r && r.ok ? (await r.json()).courses : [];
  courses.sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));   // 최신 업데이트 코스부터
}

const ytReady = new Promise((res) => {
  if (window.YT && YT.Player) return res();
  window.onYouTubeIframeAPIReady = res;
});

// ---------- 라우팅 ----------
// 주소: #/c/<코스>/<강> [/<탭>] [?t=문장]   탭: script(기본) en ko study vocab
// 탭을 바꿀 때도 주소가 바뀌므로 휴대폰·브라우저의 "뒤로"로 직전 화면(스크롤 위치까지)으로 돌아간다.
let cleanup = null;
let curLesson = null;   // { key, setTab }
const TABS = ["script", "en", "ko", "study", "vocab"];
const parseHash = () => {
  const m = location.hash.match(/^#\/c\/([^/?]+)\/(\d+)(?:\/(\w+))?/);
  if (!m) return null;
  return { cid: decodeURIComponent(m[1]), idx: +m[2], tab: TABS.includes(m[3]) ? m[3] : "script" };
};
async function route() {
  const h = parseHash();
  if (h && curLesson && curLesson.key === `${h.cid}/${h.idx}`) { curLesson.setTab(h.tab); return; }
  closeWord();
  if (cleanup) { cleanup(); cleanup = null; }
  curLesson = null;
  await loadCourses();
  if (h) {
    const c = courses.find((c) => c.id === h.cid);
    if (c && c.lessons[h.idx]) return showLesson(c, h.idx, h.tab);
  }
  showHome();
}
window.addEventListener("hashchange", () => { try { sessionStorage.setItem("et:nav", "1"); } catch {} route(); });
const goBack = () => {
  let inApp = false; try { inApp = !!sessionStorage.getItem("et:nav"); } catch {}
  if (inApp && history.length > 1) history.back(); else location.hash = "#/";
};

// ---------- 홈 ----------
function nextIndex(c) {
  const i = c.lessons.findIndex((l) => !progress[l.videoId]?.done);
  return i < 0 ? 0 : i;
}

function showHome() {
  $("#crumb").textContent = "";
  document.title = "English Tube";
  if (!courses.length) {
    app.innerHTML = `<div class="empty"><b>아직 코스가 없어요.</b><br><br>터미널에서 이렇게 추가하세요:<br><br>
      <code>./tube add "코스 이름" https://www.youtube.com/playlist?list=...</code><br><br>
      영상, 재생목록, 채널 URL 모두 가능해요. 추가한 뒤 이 페이지를 새로고침하세요.</div>`;
    return;
  }
  let html = `<h2 class="h2">내 코스</h2>`;
  for (const c of courses) {
    const done = c.lessons.filter((l) => progress[l.videoId]?.done).length;
    const pct = c.lessons.length ? Math.round((done / c.lessons.length) * 100) : 0;
    const ni = nextIndex(c);
    html += `<div class="course">
      <div class="course-head"><h3>${esc(c.title)}</h3>
        <a href="#/c/${encodeURIComponent(c.id)}/${ni}"><button class="primary">${done ? "이어서 학습" : "시작하기"} · ${ni + 1}강</button></a></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div style="color:var(--sub);font-size:13px;margin-bottom:6px">${done}/${c.lessons.length} 완료 (${pct}%)</div>
      <details ${c.lessons.length <= 12 ? "open" : ""}><summary style="cursor:pointer;color:var(--sub);font-size:14px">레슨 목록 · 전체 ${c.lessons.length}강 (눌러서 펼치기)</summary>
      <ul class="lessons">${c.lessons.map((l, i) => {
        const p = progress[l.videoId];
        const meta = [l.channel, l.duration ? fmt(l.duration) : "", c.type === "song" ? "노래 · 핵심 표현" : c.type === "movie" ? "영화 · 핵심 표현" : l.ko === "none" ? "영어 자막만" : ""].filter(Boolean).join(" · ");
        return `<li class="${p?.done ? "done" : ""}"><a href="#/c/${encodeURIComponent(c.id)}/${i}">
          <span class="n">${i + 1}</span><span class="t">${esc(l.title)}</span><span class="m">${esc(meta)}</span></a></li>`;
      }).join("")}</ul></details></div>`;
  }
  if (starred.length) {
    html += `<h2 class="h2">복습 문장 (${starred.length})</h2><div class="course"><ul class="starred">${starred.slice().reverse().map((s) => {
      const c = courses.find((c) => c.lessons.some((l) => l.videoId === s.vid));
      const li = c ? c.lessons.findIndex((l) => l.videoId === s.vid) : -1;
      const link = c ? `#/c/${encodeURIComponent(c.id)}/${li}?t=${s.i}` : "";
      return `<li><div>${esc(s.en)}</div>${s.ko ? `<div class="ko">${esc(s.ko)}</div>` : ""}
        <div class="src">${esc(s.title)} · ${fmt(s.s)}${link ? ` <a href="${link}"><button>들으러 가기</button></a>` : ""}
        <button data-unstar="${s.vid}:${s.i}">삭제</button></div></li>`;
    }).join("")}</ul></div>`;
  }
  app.innerHTML = html;
  app.querySelectorAll("[data-unstar]").forEach((b) => b.onclick = () => {
    const [vid, i] = b.dataset.unstar.split(":");
    starred = starred.filter((s) => !(s.vid === vid && s.i === +i));
    saveStarred(); showHome();
  });
}

// ---------- 단어·숙어 찾기 도우미 ----------
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isPhrase = (w) => /표현|구|숙어|관용/.test(w.pos || "") || /\s/.test(w.w.trim());
// 단어장 항목을 문장 안에서 찾는 정규식 (앞뒤가 다른 글자에 붙어 있으면 무시: great 속 eat 같은 것)
const entryRx = (w) => { try { return new RegExp(`(?<![A-Za-z])(?:${w.find || reEsc(w.w.replace(/[?!.]+$/, ""))})(?![A-Za-z])`, "gi"); } catch { return null; } };

// 전체 강의 단어 사전 (data/dict.json, 처음 필요할 때 한 번 받음)
let DICT = null;
const loadDict = () => DICT || (DICT = fetch("data/dict.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
const lemmas = (t) => {
  const w = t.toLowerCase().replace(/[’]/g, "'").replace(/^[^a-z]+|[^a-z']+$/g, "").replace(/'s$/, "");
  const c = [w];
  if (w.endsWith("ies")) c.push(w.slice(0, -3) + "y");
  if (w.endsWith("es")) c.push(w.slice(0, -2));
  if (w.endsWith("s")) c.push(w.slice(0, -1));
  if (w.endsWith("ied")) c.push(w.slice(0, -3) + "y");
  if (w.endsWith("ed")) c.push(w.slice(0, -2), w.slice(0, -1));
  if (w.endsWith("ing")) c.push(w.slice(0, -3), w.slice(0, -3) + "e");
  if (/(.)\1(ed|ing)$/.test(w)) c.push(w.replace(/(.)\1(ed|ing)$/, "$1"));
  if (w.endsWith("ly")) c.push(w.slice(0, -2));
  if (w.endsWith("er")) c.push(w.slice(0, -2));
  return [...new Set(c.filter(Boolean))];
};

// 끊어 읽기: 쉼표·접속사·관계사·전치사 앞에서 의미 단위로 나눈다 (자동)
const BR_CONJ = new Set("and but or so because when while if although though unless until before after since which who whom whose where whether".split(" "));
const BR_PREP = new Set("in on at for with about from into through during without between against under over by".split(" "));
function chunkBreaks(text) {
  const toks = [...text.matchAll(/\S+/g)].map((m) => ({ s: m.index, w: m[0] }));
  const out = []; let len = 0;
  toks.forEach((t, i) => {
    if (i === 0) { len = 1; return; }
    const prev = toks[i - 1].w, low = t.w.toLowerCase().replace(/[^a-z']/g, ""), rest = toks.length - i;
    let br = false;
    if (/[.?!]["”']?$/.test(prev)) br = true;
    else if (/[,;:—–]$/.test(prev) || /^[—–-]+$/.test(t.w)) br = len >= 2 && rest >= 2;
    else if (BR_CONJ.has(low) || (low === "that" && len >= 4)) br = len >= 3 && rest >= 2;
    else if (BR_PREP.has(low) || (low === "to" && len >= 5)) br = len >= 4 && rest >= 2;
    if (br) { out.push(t.s); len = 1; } else len++;
  });
  return out;
}

// ---------- 단어 팝업 (영상·스크립트·본문에서 단어를 누르면) ----------
let wordCtl = null;   // 레슨이 열려 있을 때 { open(entry|null, token, ctx) } 등록
function closeWord() {
  const p = document.getElementById("wpop");
  if (p && !p.hidden) { p.hidden = true; wordCtl?.onClose?.(); }
}

// ---------- 레슨 ----------
async function showLesson(course, idx, tab0 = "script") {
  const lesson = course.lessons[idx];
  const vid = lesson.videoId;
  const base = `#/c/${encodeURIComponent(course.id)}/${idx}`;
  $("#crumb").textContent = `${course.title} › ${idx + 1}. ${lesson.title}`;
  document.title = lesson.title;
  app.innerHTML = "";
  app.append($("#lesson-tpl").content.cloneNode(true));
  const root = $(".lesson");
  curLesson = { key: `${course.id}/${idx}`, setTab: () => {} };

  $("#lb-title").textContent = `${idx + 1}강 · ${lesson.title}`;
  // 팝송 코스: 가사(저작권)는 싣지 않고, 공식 뮤직비디오 + 핵심 표현·단어만 보여 준다
  const isMovie = course.type === "movie"; // 영화도 팝송처럼: 대사 전체는 싣지 않는다
  const isSong = course.type === "song" || isMovie;
  if (isSong) { root.classList.add("song"); tab0 = "vocab"; }
  const [subs, vocab] = await Promise.all([
    isSong ? Promise.resolve({ sentences: [] }) : fetch(`data/subs/${vid}.json`, { cache: "no-store" }).then((r) => r.json()),
    fetch(`data/vocab/${vid}.json`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const S = subs.sentences;
  const W = vocab?.words || [];
  const RX = W.map(entryRx);
  $("#script-title").textContent = `스크립트 ${S.length}`;
  $("#vocab-title").textContent = W.length ? `${isSong ? "표현·단어" : "단어"} ${W.length}` : "단어";

  // 문장 안의 단어장 항목 위치 (겹치면 긴 것 우선)
  const hitsOf = (text) => {
    const hits = [];
    RX.forEach((re, k) => {
      if (!re) return;
      re.lastIndex = 0; let m;
      while ((m = re.exec(text))) { if (!m[0]) { re.lastIndex++; continue; } hits.push([m.index, m.index + m[0].length, k]); }
    });
    hits.sort((a, b) => a[0] - b[0] || (b[1] - b[0]) - (a[1] - a[0]));
    const out = []; let endAt = -1;
    for (const h of hits) if (h[0] >= endAt) { out.push(h); endAt = h[1]; }
    return out;
  };
  const plain = (s, words) => !words ? esc(s) : s.split(/([A-Za-z][A-Za-z'’]*(?:-[A-Za-z]+)*)/).map((p, j) => (j % 2 ? `<span class="tw">${esc(p)}</span>` : esc(p))).join("");
  // 문장 → HTML: 단어장 항목은 밑줄(gw), words=true면 나머지 단어도 누를 수 있게(tw), breaks는 끊어 읽기 표시
  const markup = (text, { words = false, breaks = [] } = {}) => {
    const hits = hitsOf(text);
    const bs = breaks.filter((b) => !hits.some((h) => b > h[0] && b < h[1]));
    const cuts = [...new Set([0, text.length, ...bs, ...hits.flatMap((h) => [h[0], h[1]])])].sort((a, b) => a - b);
    let out = "";
    for (let j = 0; j < cuts.length - 1; j++) {
      const a = cuts[j], b = cuts[j + 1];
      if (j > 0 && bs.includes(a)) out += `<i class="sl">/</i>`;
      const h = hits.find((h) => h[0] === a);
      const seg = text.slice(a, b);
      out += h ? `<span class="gw" data-k="${h[2]}">${esc(seg)}</span>` : plain(seg, words);
    }
    return out;
  };
  const hl = (text, re) => {
    if (!re) return esc(text);
    re.lastIndex = 0;
    const m = re.exec(text);
    if (!m) return esc(text);
    return esc(text.slice(0, m.index)) + "<mark>" + esc(m[0]) + "</mark>" + esc(text.slice(m.index + m[0].length));
  };

  // 단어 카드 (단어장 목록과 팝업에서 같이 씀)
  const cardHTML = (w, k, { clip = true, other = "" } = {}) => {
    const re = k != null ? RX[k] : entryRx(w);
    const s = clip && w.i != null ? S[w.i] : null;
    return `<div class="vw-head"><b class="vw-w">${esc(w.w)}</b>${w.ipa ? `<span class="vw-ipa">${esc(w.ipa)}</span>` : ""}${w.pos ? `<span class="vw-pos">${esc(w.pos)}</span>` : ""}
        <span class="vw-say"><button data-say="${esc(w.w)}" data-lang="en-US" data-file="${w.a || ""}" title="미국식 발음">🔊</button><button data-say="${esc(w.w)}" data-lang="en-US" data-file="${w.a || ""}" data-slow="1" title="미국식 천천히">🐢</button><button data-say="${esc(w.w)}" data-lang="en-GB" data-file="${w.ab || ""}" title="영국식 발음">🇬🇧</button></span></div>
      <div class="vw-ko">${esc(w.ko)}</div>${other}
      ${s ? `<div class="vw-clip" data-i="${w.i}" title="영상에서 원어민 발음 듣기"><span class="vw-tag">▶ 영상 속 문장</span><div class="vw-en">${hl(s.en, re)}</div>${s.ko ? `<div class="vw-k">${esc(s.ko)}</div>` : ""}</div>` : ""}
      ${w.ex ? `<div class="vw-ex"><span class="vw-tag">예문</span><span class="vw-exsay"><button data-say="${esc(w.ex[0])}" data-lang="en-US" data-file="${w.xa || ""}" title="예문 미국식">🔊</button><button data-say="${esc(w.ex[0])}" data-lang="en-GB" data-file="${w.xab || ""}" title="예문 영국식">🇬🇧</button></span><div class="vw-en">${hl(w.ex[0], re)}</div><div class="vw-k">${esc(w.ex[1])}</div></div>` : ""}`;
  };

  // ---- 탭 1: 스크립트 (영상과 함께 문장 목록) ----
  const list = $("#script");
  const isStar = (i) => starred.some((s) => s.vid === vid && s.i === i);
  list.innerHTML = S.map((s, i) => `<li data-i="${i}" class="${isStar(i) ? "starred-s" : ""}">
    <span class="tm">${fmt(s.s)}</span><div class="en">${markup(s.en, { words: true })}</div>${s.ko ? `<div class="ko">${esc(s.ko)}</div>` : ""}</li>`).join("");

  // ---- 탭 2·3: 영어 본문 / 한글 본문 (문단으로 이어서 읽기) ----
  const paras = [];
  S.forEach((s, i) => {
    const gap = i ? s.s - (S[i - 1].e || S[i - 1].s) : 0;
    if (!i || gap > 1.6 || paras[paras.length - 1].length >= 6) paras.push([i]); else paras[paras.length - 1].push(i);
  });
  const readEn = $("#read-en"), readKo = $("#read-ko");
  readEn.innerHTML = `<p class="rd-note">문장을 누르면 그 부분부터 재생, 밑줄 친 표현이나 단어를 누르면 뜻이 나와요.</p>` +
    paras.map((p) => `<p>${p.map((i) => `<span class="rs" data-i="${i}">${markup(S[i].en, { words: true })}</span>`).join(" ")}</p>`).join("");
  const hasKo = S.some((s) => s.ko);
  readKo.innerHTML = hasKo ? `<p class="rd-note">문장을 누르면 그 부분부터 영상이 재생돼요.</p>` +
    paras.map((p) => `<p>${p.map((i) => `<span class="rs" data-i="${i}">${esc(S[i].ko || "…")}</span>`).join(" ")}</p>`).join("")
    : `<p class="rd-note">이 강의는 아직 한글 번역이 없어요.</p>`;

  // ---- 탭 4: 문장 분석 (끊어 읽기 + 숙어·표현 + 해석) ----
  const study = $("#study");
  study.innerHTML = `<li class="st-help"><b>읽는 법</b> · <i class="sl">/</i> 표시는 의미 단위로 끊어 읽는 자리예요(자동 분석). 밑줄은 이 강의의 숙어·표현·단어이고, 누르면 발음과 예문이 나와요. 다른 단어도 누르면 뜻을 찾아 줘요.</li>` +
    S.map((s, i) => {
      const ks = [...new Set(hitsOf(s.en).map((h) => h[2]))];
      return `<li data-i="${i}"><div class="st-top"><span class="st-n">${i + 1}</span><span class="tm2">${fmt(s.s)}</span><button class="st-play" data-i="${i}" title="이 문장만 듣기">▶ 듣기</button></div>
        <div class="st-en">${markup(s.en, { words: true, breaks: chunkBreaks(s.en) })}</div>
        ${ks.length ? `<ul class="st-ex">${ks.map((k) => `<li data-k="${k}"><b>${esc(W[k].w)}</b>${isPhrase(W[k]) ? `<span class="st-tag">숙어·표현</span>` : ""} ${esc(W[k].ko)}</li>`).join("")}</ul>` : ""}
        ${s.ko ? `<div class="st-ko">${esc(s.ko)}</div>` : ""}</li>`;
    }).join("");

  // ---- 탭 5: 단어장 ----
  const vlist = $("#vocab");
  const nPh = W.filter(isPhrase).length;
  vlist.innerHTML = (isSong && vocab?.about ? `<li class="song-about"><b>${isMovie ? "장면 이야기" : "곡 이야기"}</b><p>${esc(vocab.about)}</p>${vocab.guide ? `<ol class="song-guide">${vocab.guide.map((g) => `<li><b>${esc(g[0])}</b> ${esc(g[1])}</li>`).join("")}</ol>` : ""}<p class="song-note">${isMovie ? "대사 전체는 저작권 때문에 싣지 않았고, 예문은 새로 만든 문장이에요. 영어 자막이 있는 영상은 자막이 켜져요(없는 영상도 있어요)." : "가사는 저작권 때문에 싣지 않았어요. 영상에 유튜브 공식 영어 자막이 켜져요."} 한글로 보려면 영상의 ⚙ 설정 → 자막 → 자동 번역 → 한국어를 고르세요(기계 번역).</p></li>` : "") +
    (W.length ? `<li class="vw-filter"><button data-f="all" class="on">전체 ${W.length}</button><button data-f="word">단어 ${W.length - nPh}</button><button data-f="phrase">숙어·표현 ${nPh}</button></li>` +
    W.map((w, k) => `<li data-k="${k}" class="vw-item ${isPhrase(w) ? "is-phrase" : "is-word"}">${cardHTML(w, k)}</li>`).join("")
    : `<li class="vw-empty">이 강의는 아직 단어 정리가 없어요.</li>`);
  vlist.querySelector(".vw-filter")?.addEventListener("click", (e) => {
    const f = e.target.dataset.f; if (!f) return;
    vlist.querySelectorAll(".vw-filter button").forEach((b) => b.classList.toggle("on", b.dataset.f === f));
    vlist.querySelectorAll(".vw-item").forEach((li) => { li.hidden = f !== "all" && !li.classList.contains(f === "word" ? "is-word" : "is-phrase"); });
  });

  // 문장 번호 → 각 탭의 요소 (현재 문장 강조·따라가기)
  const views = {
    script: { el: list, items: [...list.children] },
    en: { el: readEn, items: [] }, ko: { el: readKo, items: [] },
    study: { el: study, items: [] }, vocab: { el: vlist, items: [] },
  };
  readEn.querySelectorAll(".rs").forEach((e) => (views.en.items[+e.dataset.i] = e));
  readKo.querySelectorAll(".rs").forEach((e) => (views.ko.items[+e.dataset.i] = e));
  study.querySelectorAll(":scope > li[data-i]").forEach((e) => (views.study.items[+e.dataset.i] = e));
  const items = views.script.items;

  // ---- 탭 전환 (주소에 기록 → 뒤로 가기로 직전 탭·위치로) ----
  const isPhone = () => window.matchMedia("(max-width: 900px)").matches;
  let tab = null;
  const scrollPos = {};
  const paneTop = () => $(".right").getBoundingClientRect().top + window.scrollY - (isPhone() ? $(".stick").offsetHeight : 70);
  const setTab = (t) => {
    if (isSong) t = "vocab";
    if (t === tab) return;
    if (tab) scrollPos[tab] = isPhone() ? window.scrollY : views[tab].el.scrollTop;
    tab = t;
    $("#tabs").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    for (const k in views) views[k].el.hidden = k !== t;
    $("#follow-wrap").hidden = t === "vocab";
    root.classList.toggle("tab-vocab", t === "vocab");
    root.dataset.tab = t;
    $("#vocab-btn").innerHTML = t === "script" ? "📖 단어" : "↩ 스크립트";
    requestAnimationFrame(() => {
      if (scrollPos[t] != null) {
        if (isPhone()) window.scrollTo({ top: scrollPos[t] }); else views[t].el.scrollTop = scrollPos[t];
      } else if (views[t].items[cur]) follow(views[t].items[cur], false);
      else if (isPhone() && window.scrollY > paneTop()) window.scrollTo({ top: paneTop() });
    });
  };
  curLesson.setTab = setTab;
  const goTab = (t) => { const h = base + (t === "script" ? "" : "/" + t); if (location.hash !== h) location.hash = h; else setTab(t); };
  $("#tabs").onclick = (e) => e.target.dataset.tab && goTab(e.target.dataset.tab);
  $("#vocab-btn").onclick = () => {
    if (tab === "script") goTab("vocab");
    else { let inApp = false; try { inApp = !!sessionStorage.getItem("et:nav"); } catch {} inApp ? history.back() : goTab("script"); }
  };
  $("#back-btn").onclick = goBack;

  // 발음 듣기 — 미리 녹음한 파일(data/audio) 재생. 미국식 기본, 영국식은 🇬🇧.
  // (아이폰 기기 음성은 무음 모드·홈 화면 앱에서 소리가 안 나는 경우가 많아 파일을 쓴다)
  const audio = new Audio();
  audio.preload = "none";
  const sayTTS = (text, lang, slow) => {   // 파일이 없을 때만 쓰는 예비 수단
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = speechSynthesis.getVoices().find((v) => v.lang === lang);
    u.lang = lang; if (v) u.voice = v;
    u.rate = slow ? 0.6 : 0.95;
    speechSynthesis.speak(u);
  };
  const say = (b) => {
    try { player?.pauseVideo?.(); } catch {}
    window.speechSynthesis?.cancel(); audio.pause();
    const slow = !!b.dataset.slow;
    if (b.dataset.file) {
      audio.src = `data/audio/${b.dataset.file}`;
      audio.playbackRate = slow ? 0.65 : 1;
      audio.preservesPitch = true;
      audio.play().catch(() => sayTTS(b.dataset.say, b.dataset.lang, slow));
    } else sayTTS(b.dataset.say, b.dataset.lang, slow);
  };

  // 상태
  let rng = null, pick = -2; // 구간 반복: rng=[시작,끝], pick: -2 꺼짐, -1 시작 고르는 중, n 끝 고르는 중
  let cur = -1, repeat = false, autoPause = false, pausedAt = -1, player = null, timer = null, clipStop = -1;

  // 자막 모드
  const setMode = (m) => {
    settings.mode = m; saveSettings();
    root.classList.remove("m-both", "m-en", "m-ko", "m-hide");
    root.classList.add("m-" + m);
    $("#modes").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
  };
  setMode(settings.mode);
  $("#modes").onclick = (e) => e.target.dataset.mode && setMode(e.target.dataset.mode);

  const setRate = (r) => {
    settings.rate = r; saveSettings();
    player?.setPlaybackRate?.(r);
    $("#rates").querySelectorAll("button").forEach((b) => b.classList.toggle("on", +b.dataset.rate === r));
  };
  $("#rates").onclick = (e) => e.target.dataset.rate && setRate(+e.target.dataset.rate);

  $("#follow").checked = settings.follow;
  root.classList.toggle("following", settings.follow);
  $("#follow").onchange = (e) => {
    settings.follow = e.target.checked; saveSettings();
    root.classList.toggle("following", settings.follow);
    if (settings.follow && cur >= 0 && views[tab].items[cur]) follow(views[tab].items[cur]);
  };

  const findIdx = (t) => {
    let lo = 0, hi = S.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (S[mid].s <= t + 0.05) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans;
  };

  const setStarBtn = (on) => { $("#star").innerHTML = on ? "<b>★</b><span>저장됨</span>" : "<b>☆</b><span>저장</span>"; };
  const setPlayBtn = (playing) => { $("#play").innerHTML = playing ? "<b>⏸</b><span>정지</span>" : "<b>▶</b><span>재생</span>"; };
  const follow = (el, smooth = true) => {
    if (!el || el.offsetParent === null) return;
    const behavior = smooth ? "smooth" : "auto";
    if (isPhone()) {
      // 위에 고정된 영상 영역 바로 아래로 현재 문장을 가져온다
      const top = el.getBoundingClientRect().top + window.scrollY - $(".stick").offsetHeight - 8;
      window.scrollTo({ top, behavior });
    } else {
      const box = views[tab].el;
      const off = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      box.scrollTo({ top: off - box.clientHeight / 2 + el.offsetHeight / 2, behavior });
    }
  };

  const show = (i) => {
    if (i === cur) return;
    for (const k in views) views[k].items[cur]?.classList.remove("active", "revealed");
    cur = i;
    $("#current").classList.remove("revealed");
    const s = S[i];
    $(".cur-en").innerHTML = s ? markup(s.en, { words: true }) : "";
    $(".cur-ko").textContent = s ? s.ko : "";
    setStarBtn(s && isStar(i));
    if (s) {
      for (const k in views) views[k].items[i]?.classList.add("active");
      if (settings.follow && tab !== "vocab" && $("#wpop").hidden) follow(views[tab].items[i]);
    }
  };

  const seekTo = (i, play = true) => {
    i = Math.max(0, Math.min(S.length - 1, i));
    pausedAt = -1;
    player.seekTo(Math.max(0, S[i].s - 0.05), true);
    show(i);
    if (play) player.playVideo();
  };
  const playClip = (i) => { window.speechSynthesis?.cancel(); audio.pause(); seekTo(i); clipStop = i; };

  // ---- 단어 팝업 ----
  const pop = $("#wpop"), popBody = $("#wpop .wp-body");
  let resumeAfter = false;
  const openWord = async (k, token, ctxI) => {
    let w = k != null ? W[k] : null, other = "";
    if (!w && token) {
      const cands = lemmas(token);
      k = W.findIndex((x) => cands.includes(x.w.toLowerCase()));
      if (k >= 0) w = W[k];
      else {
        k = null;
        const d = await loadDict();
        const hit = cands.map((c) => d[c]).find(Boolean);
        if (hit) { w = hit; other = `<div class="wp-other">다른 강의에서 정리한 단어예요.</div>`; }
      }
    }
    const word = w ? w.w : token.replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, "");
    const naver = `https://en.dict.naver.com/#/search?query=${encodeURIComponent(word)}`;
    const ctx = ctxI != null && S[ctxI] ? `<div class="wp-ctx"><span class="vw-tag">이 문장에서</span><div class="vw-en">${esc(S[ctxI].en)}</div>${S[ctxI].ko ? `<div class="vw-k">${esc(S[ctxI].ko)}</div>` : ""}</div>` : "";
    popBody.innerHTML = (w ? cardHTML(w, k, { clip: k != null, other })
      : `<div class="vw-head"><b class="vw-w">${esc(word)}</b><span class="vw-say"><button data-say="${esc(word)}" data-lang="en-US" title="미국식 발음(기기 음성)">🔊</button><button data-say="${esc(word)}" data-lang="en-GB" title="영국식 발음(기기 음성)">🇬🇧</button></span></div>
         <div class="wp-none">이 강의 단어장에는 없는 단어예요. 아래 사전에서 뜻을 확인하세요.</div>`) +
      (w && k == null ? "" : "") + (!w || k == null ? ctx : "") +
      `<div class="wp-links"><a href="${naver}" target="_blank" rel="noopener">네이버 사전 ↗</a>${k != null ? `<button data-goto="${k}">📖 단어장에서 보기</button>` : ""}</div>`;
    try { resumeAfter = pop.hidden && player?.getPlayerState?.() === YT.PlayerState.PLAYING; if (resumeAfter) player.pauseVideo(); } catch {}
    pop.hidden = false;
  };
  wordCtl = { onClose: () => { audio.pause(); if (resumeAfter) { resumeAfter = false; try { player.playVideo(); } catch {} } } };
  pop.onclick = (e) => {
    if (e.target === pop || e.target.closest(".wp-x")) { closeWord(); return; }
    const b = e.target.closest("[data-say]");
    if (b) { resumeAfter = false; say(b); return; }
    const c = e.target.closest(".vw-clip");
    if (c) { resumeAfter = false; closeWord(); playClip(+c.dataset.i); return; }
    const g = e.target.closest("[data-goto]");
    if (g) {
      resumeAfter = false; closeWord(); goTab("vocab");
      setTimeout(() => { const li = vlist.querySelector(`li[data-k="${g.dataset.goto}"]`); li?.scrollIntoView({ block: "center" }); li?.classList.add("flash"); setTimeout(() => li?.classList.remove("flash"), 1500); }, 80);
    }
  };
  // 단어를 눌렀는지 확인해서 팝업을 연다. 열었으면 true
  const wordTap = (e, ctxI, plainToo = true) => {
    const g = e.target.closest(".gw");
    if (g) { openWord(+g.dataset.k, g.textContent, ctxI); return true; }
    const t = plainToo && e.target.closest(".tw");
    if (t) { openWord(null, t.textContent, ctxI); return true; }
    return false;
  };

  // 플레이어
  await ytReady;
  const startIdx = +(location.hash.match(/\?t=(\d+)/)?.[1] ?? -1);
  const resumeAt = startIdx >= 0 ? S[startIdx]?.s ?? 0 : (progress[vid]?.done ? 0 : progress[vid]?.pos || 0);
  setTab(tab0);
  player = new YT.Player("player", {
    videoId: vid,
    playerVars: { start: Math.floor(Math.max(0, resumeAt - 1)), rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, ...(isSong ? { cc_load_policy: 1, cc_lang_pref: "en", hl: "ko" } : { cc_load_policy: 0 }) },
    events: {
      onReady: () => {
        setRate(settings.rate); show(findIdx(resumeAt));
        setTimeout(() => cur >= 0 && settings.follow && tab !== "vocab" && follow(views[tab].items[cur]), 500); // 레이아웃이 잡힌 뒤 한 번 더
      },
      onStateChange: (e) => {
        // 유튜브 기본 자막은 끈다 (앱 자막과 겹치지 않게)
        if (e.data === YT.PlayerState.PLAYING && !isSong) { try { player.unloadModule("captions"); player.unloadModule("cc"); } catch {} }
        setPlayBtn(e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING);
        if (e.data === YT.PlayerState.ENDED) markDone(false);
      },
    },
  });

  window._et = { get player() { return player; }, get cur() { return cur; }, get repeat() { return repeat; }, get tab() { return tab; }, S, W };
  timer = setInterval(() => {
    if (!player?.getCurrentTime) return;
    const t = player.getCurrentTime();
    const playing = player.getPlayerState?.() === YT.PlayerState.PLAYING;
    if (cur >= 0 && playing) {
      const s = S[cur];
      const end = Math.max(s.e, (S[cur + 1]?.s ?? s.e) - 0.05);
      if (clipStop === cur && t >= end - 0.1) { clipStop = -1; pausedAt = cur; player.pauseVideo(); return; }
      if (rng && (t >= S[rng[1]].e + 0.2 || t < S[rng[0]].s - 1.5)) { pausedAt = -1; player.seekTo(Math.max(0, S[rng[0]].s - 0.05), true); show(rng[0]); return; }
      if (repeat && t >= s.e + 0.2) { player.seekTo(s.s, true); return; }
      if (autoPause && !repeat && t >= end - 0.15 && pausedAt !== cur) { pausedAt = cur; player.pauseVideo(); return; }
    }
    if (repeat && cur >= 0) return; // 반복 중엔 문장 고정
    if (autoPause && pausedAt === cur && !playing) return; // 쉐도잉 멈춤 중엔 방금 문장 유지
    const i = findIdx(t);
    if (i !== cur) show(i);
    if (playing && t > 3) { progress[vid] = { ...(progress[vid] || {}), pos: t }; }
  }, 100);
  const saver = setInterval(saveProgress, 3000);

  // 누르기
  list.onclick = (e) => {
    const li = e.target.closest("li"); if (!li) return;
    const i = +li.dataset.i;
    if (pickTap(i)) return;
    // 밑줄 표현은 언제나, 일반 단어는 지금 나오는 문장에서만 뜻 보기 (다른 문장은 누르면 그 문장으로 이동)
    const readable = settings.mode !== "hide" || li.classList.contains("revealed");
    if (readable && wordTap(e, i, i === cur)) return;
    li.classList.add("revealed");
    seekTo(i);
  };
  const readClick = (e) => {
    const r = e.target.closest(".rs"); if (!r) return;
    if (pickTap(+r.dataset.i)) return;
    if (wordTap(e, +r.dataset.i)) return;
    seekTo(+r.dataset.i);
  };
  readEn.onclick = readClick;
  readKo.onclick = readClick;
  study.onclick = (e) => {
    const pl = e.target.closest("li[data-i]");
    if (pl && pickTap(+pl.dataset.i)) return;
    const p = e.target.closest(".st-play");
    if (p) { playClip(+p.dataset.i); return; }
    const ex = e.target.closest(".st-ex li");
    const li = e.target.closest("li[data-i]");
    if (ex) { openWord(+ex.dataset.k, "", li ? +li.dataset.i : null); return; }
    if (li) wordTap(e, +li.dataset.i);
  };
  vlist.onclick = (e) => {
    const b = e.target.closest("[data-say]");
    if (b) { say(b); return; }
    const c = e.target.closest(".vw-clip");
    if (c) playClip(+c.dataset.i);
  };
  $("#current").onclick = (e) => {
    const cl = $("#current").classList;
    if ((settings.mode !== "hide" || cl.contains("revealed")) && wordTap(e, cur)) return;
    cl.toggle("revealed");
  };
  const togglePlay = () => {
    if (player.getPlayerState() === YT.PlayerState.PLAYING) player.pauseVideo();
    else { pausedAt = cur; player.playVideo(); }
  };
  $("#play").onclick = togglePlay;
  $("#prev").onclick = () => seekTo(cur - 1);
  $("#next").onclick = () => seekTo(cur + 1);
  $("#replay").onclick = () => seekTo(cur);
  const toggleRepeat = () => { repeat = !repeat; $("#repeat").classList.toggle("on", repeat); if (repeat && cur >= 0) seekTo(cur); };
  const toggleAuto = () => { autoPause = !autoPause; pausedAt = cur; $("#autopause").classList.toggle("on", autoPause); };
  $("#repeat").onclick = toggleRepeat;
  // ---- 여러 문장 구간 반복 ----
  const hint = $("#range-hint");
  const paintRange = () => {
    for (const k in views) views[k].items.forEach((el, j) => {
      el?.classList.toggle("in-range", !!rng && j >= rng[0] && j <= rng[1]);
      el?.classList.toggle("rg-a", !rng && pick >= 0 && j === pick);
    });
    $("#range").classList.toggle("on", !!rng || pick > -2);
    hint.hidden = pick === -2 && !rng;
    hint.innerHTML = pick === -1 ? "구간 반복: <b>시작 문장</b>을 누르세요 <button data-x>취소</button>"
      : pick >= 0 ? `구간 반복: ${pick + 1}번부터 · <b>끝 문장</b>을 누르세요 <button data-x>취소</button>`
      : rng ? `🔂 ${rng[0] + 1}~${rng[1] + 1}번 문장 (${rng[1] - rng[0] + 1}문장) 반복 중 <button data-x>끄기</button>` : "";
  };
  const clearRange = () => { rng = null; pick = -2; paintRange(); };
  const pickTap = (i) => {
    if (pick === -2) return false;
    if (pick === -1) { pick = i; paintRange(); return true; }
    rng = [Math.min(pick, i), Math.max(pick, i)]; pick = -2;
    if (repeat) toggleRepeat();
    paintRange(); seekTo(rng[0]);
    return true;
  };
  const toggleRange = () => {
    if (rng || pick > -2) { clearRange(); return; }
    pick = -1; paintRange();
  };
  $("#range").onclick = toggleRange;
  hint.onclick = (e) => { if (e.target.closest("[data-x]")) clearRange(); };
  $("#autopause").onclick = toggleAuto;
  const toggleStar = () => {
    if (cur < 0) return;
    if (isStar(cur)) starred = starred.filter((s) => !(s.vid === vid && s.i === cur));
    else starred.push({ vid, i: cur, s: S[cur].s, en: S[cur].en, ko: S[cur].ko, title: lesson.title });
    saveStarred();
    items[cur].classList.toggle("starred-s", isStar(cur));
    setStarBtn(isStar(cur));
  };
  $("#star").onclick = toggleStar;

  const go = (i) => { location.hash = `#/c/${encodeURIComponent(course.id)}/${i}`; };
  function markDone(navigate = true) {
    progress[vid] = { ...(progress[vid] || {}), done: true, pos: 0 };
    saveProgress();
    if (navigate) idx + 1 < course.lessons.length ? go(idx + 1) : (location.hash = "#/");
  }
  $("#done").textContent = idx + 1 < course.lessons.length ? "완료하고 다음 레슨 →" : "완료 (코스 마지막)";
  $("#done").onclick = () => markDone(true);
  $("#prev-lesson").disabled = idx === 0;
  $("#prev-lesson").onclick = () => idx > 0 && go(idx - 1);

  const onKey = (e) => {
    if (e.target.matches?.("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === "Escape") { closeWord(); return; }
    if (k === " ") { e.preventDefault(); togglePlay(); }
    else if (k === "ArrowLeft") { e.preventDefault(); seekTo(cur - 1); }
    else if (k === "ArrowRight") { e.preventDefault(); seekTo(cur + 1); }
    else if (k === "ArrowDown") { e.preventDefault(); seekTo(cur); }
    else if (k === "r" || k === "R") toggleRepeat();
    else if (k === "a" || k === "A") toggleRange();
    else if (k === "p" || k === "P") toggleAuto();
    else if (k === "s" || k === "S") toggleStar();
    else if (["1", "2", "3", "4"].includes(k)) setMode(["both", "en", "ko", "hide"][+k - 1]);
  };
  document.addEventListener("keydown", onKey);

  cleanup = () => {
    clearInterval(timer); clearInterval(saver); saveProgress();
    window.speechSynthesis?.cancel(); audio.pause();
    document.removeEventListener("keydown", onKey);
    wordCtl = null;
    try { player?.destroy(); } catch {}
  };
}

window.addEventListener("beforeunload", saveProgress);
const firstRoute = route();

// 오프라인 대비 (https 또는 localhost에서만 동작)
if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("sw.js").then(async () => {
    const reg = await navigator.serviceWorker.ready;
    await firstRoute.catch(() => {});
    const urls = courses.flatMap((c) => c.lessons.flatMap((l) => [`data/subs/${l.videoId}.json`, `data/vocab/${l.videoId}.json`])).concat(["data/dict.json"]);
    reg.active?.postMessage({ type: "precache", urls });
  }).catch(() => {});
}
