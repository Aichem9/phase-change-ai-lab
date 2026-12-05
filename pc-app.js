// 상태 변화 × AI 실습실 — 화면과 활동
(function () {
  const P = window.PC, D = P.DATASETS;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  const PRED_T = 13; // 예측할 시각(처음 3분 + 10분)

  // 다른 스크립트(pc-online.js)가 채우는 연결점
  const App = window.PCApp = {
    save: async () => {},          // (activity, data) → 서버 저장
    onDone: () => {},
    gotoFeedback: null
  };

  // ================= 공용: 캔버스 그래프 =================
  function setupCanvas(cv) {
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || cv.parentElement.clientWidth || 600;
    // 처음 적힌 height 속성을 기준 높이로 기억한다(cv.height를 바꾸면 속성도 바뀌어 고배율 화면에서 계속 커지는 문제 방지)
    if (!cv.dataset.h) cv.dataset.h = cv.getAttribute('height') || '300';
    const h = Number(cv.dataset.h);
    if (cv._w !== w || cv._dpr !== dpr) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px';
      cv._w = w; cv._dpr = dpr;
    }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // o: {xMin,xMax,yMin,yMax,xLabel,yLabel,series:[{pts,color,type,dash,width,r}],shades:[{x0,x1,color}],vlines:[{x,color,label,dash}],hlines,marks:[{x,y,color,label,shape}]}
  function chart(cv, o) {
    const { ctx, w, h } = setupCanvas(cv);
    const L = 48, R = 12, T = 14, B = 34;
    const X = (x) => L + (x - o.xMin) / (o.xMax - o.xMin) * (w - L - R);
    const Y = (y) => T + (o.yMax - y) / (o.yMax - o.yMin) * (h - T - B);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    // 구간 칠하기
    (o.shades || []).forEach(s => { ctx.fillStyle = s.color; ctx.fillRect(X(s.x0), T, X(s.x1) - X(s.x0), h - T - B); if (s.label) { ctx.fillStyle = s.textColor || '#334155'; ctx.font = 'bold 10px Pretendard, sans-serif'; ctx.fillText(s.label, X(s.x0) + 3, T + 12); } });
    // 눈금
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.fillStyle = '#64748b'; ctx.font = '10px JetBrains Mono, monospace';
    const step = (a, b, n) => { const raw = (b - a) / n, m = Math.pow(10, Math.floor(Math.log10(raw))); return [1, 2, 5, 10].map(k => k * m).find(k => k >= raw); };
    const ys = step(o.yMin, o.yMax, 6), xs = step(o.xMin, o.xMax, 8);
    for (let y = Math.ceil(o.yMin / ys) * ys; y <= o.yMax + 1e-9; y += ys) { ctx.beginPath(); ctx.moveTo(L, Y(y)); ctx.lineTo(w - R, Y(y)); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(String(+y.toFixed(2)), L - 5, Y(y) + 3); }
    for (let x = Math.ceil(o.xMin / xs) * xs; x <= o.xMax + 1e-9; x += xs) { ctx.beginPath(); ctx.moveTo(X(x), T); ctx.lineTo(X(x), h - B); ctx.stroke(); ctx.textAlign = 'center'; ctx.fillText(String(+x.toFixed(2)), X(x), h - B + 13); }
    if (o.yMin < 0 && o.yMax > 0) { ctx.strokeStyle = '#94a3b8'; ctx.beginPath(); ctx.moveTo(L, Y(0)); ctx.lineTo(w - R, Y(0)); ctx.stroke(); }
    ctx.fillStyle = '#475569'; ctx.font = 'bold 10px Pretendard, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(o.xLabel || '', (L + w - R) / 2, h - 4);
    ctx.save(); ctx.translate(11, (T + h - B) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(o.yLabel || '', 0, 0); ctx.restore();
    // 보조선
    (o.hlines || []).forEach(v => { ctx.strokeStyle = v.color; ctx.setLineDash(v.dash || [4, 4]); ctx.beginPath(); ctx.moveTo(L, Y(v.y)); ctx.lineTo(w - R, Y(v.y)); ctx.stroke(); ctx.setLineDash([]); if (v.label) { ctx.fillStyle = v.color; ctx.textAlign = 'right'; ctx.font = 'bold 10px Pretendard, sans-serif'; ctx.fillText(v.label, w - R - 3, Y(v.y) - 4); } });
    (o.vlines || []).forEach(v => { ctx.strokeStyle = v.color; ctx.setLineDash(v.dash || [4, 4]); ctx.beginPath(); ctx.moveTo(X(v.x), T); ctx.lineTo(X(v.x), h - B); ctx.stroke(); ctx.setLineDash([]); if (v.label) { ctx.fillStyle = v.color; ctx.textAlign = 'left'; ctx.font = 'bold 10px Pretendard, sans-serif'; ctx.fillText(v.label, X(v.x) + 3, h - B - 5); } });
    // 계열
    ctx.save(); ctx.beginPath(); ctx.rect(L, T, w - L - R, h - T - B); ctx.clip();
    (o.series || []).forEach(s => {
      if (s.type === 'line') {
        ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 2; ctx.setLineDash(s.dash || []);
        ctx.beginPath(); s.pts.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y)))); ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.fillStyle = s.color;
        s.pts.forEach(p => { ctx.globalAlpha = p.a ?? 1; ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), s.r || 3, 0, Math.PI * 2); ctx.fill(); });
        ctx.globalAlpha = 1;
      }
    });
    ctx.restore();
    (o.marks || []).forEach(m => {
      ctx.fillStyle = m.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath();
      if (m.shape === 'diamond') { ctx.moveTo(X(m.x), Y(m.y) - 8); ctx.lineTo(X(m.x) + 8, Y(m.y)); ctx.lineTo(X(m.x), Y(m.y) + 8); ctx.lineTo(X(m.x) - 8, Y(m.y)); ctx.closePath(); }
      else ctx.arc(X(m.x), Y(m.y), 7, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      if (m.label) { ctx.font = 'bold 11px Pretendard, sans-serif'; ctx.textAlign = m.align || 'right'; ctx.fillStyle = m.color; ctx.fillText(m.label, X(m.x) + (m.align === 'left' ? 11 : -11), Y(m.y) + (m.dy || -9)); }
    });
    cv._inv = (px) => o.xMin + (px - L) / (w - L - R) * (o.xMax - o.xMin);
  }

  const yRange = (ds) => (ds.mode === 'heat' ? [0, 170] : [-50, 30]);
  const PHASE_COLOR = { L: '#0ea5e9', S: '#2563eb', LG: '#f97316', LS: '#8b5cf6' };

  function dsButtons(box, current, onPick) {
    box.innerHTML = Object.values(D).map(d => `<button data-ds="${d.id}" class="ds-btn ${d.id === current ? 'on' : ''} px-3 py-2 rounded-xl border text-sm font-bold" style="border-color:${d.color};color:${d.color};background:${d.color}10">${d.name}<span class="ml-1 text-[11px] font-normal">(${d.sub})</span></button>`).join('');
    box.querySelectorAll('[data-ds]').forEach(b => b.onclick = () => onPick(b.dataset.ds));
  }

  // ================= 탭 =================
  let curTab = 0;
  function showTab(n) {
    curTab = Number(n);
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', Number(b.dataset.tab) === curTab));
    document.querySelectorAll('[data-sec]').forEach(s => s.classList.toggle('hidden', Number(s.dataset.sec) !== curTab));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    requestAnimationFrame(() => { if (curTab === 0) drawIntro(); if (curTab === 1) s1Draw(); if (curTab === 2) { s2DrawRule(); s2DrawPred(); } if (curTab === 3) { s3Draw(); s3Sim.ensure(); } });
  }
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  document.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => showTab(b.dataset.goto));
  App.markDone = (n) => document.querySelector(`[data-tab="${n}"]`)?.classList.add('done');

  // ================= 0. 들어가기: 작은 그래프 4개 =================
  function drawIntro() {
    const box = $('intro-charts');
    if (!box.children.length) box.innerHTML = Object.values(D).map(d => `<div><div class="text-[11px] font-bold" style="color:${d.color}">${d.name}</div><canvas id="ic-${d.id}" height="130"></canvas></div>`).join('');
    Object.values(D).forEach(d => {
      const [a, b] = d.mode === 'heat' ? [0, 120] : [-25, 25];
      chart($(`ic-${d.id}`), { xMin: 0, xMax: d.data[d.data.length - 1].t, yMin: a, yMax: b, xLabel: '시간(분)', yLabel: '℃', series: [{ pts: d.data.map(p => ({ x: p.t, y: p.T })), color: d.color, r: 2 }] });
    });
  }

  // ================= 1. 꺾이는 지점 찾기 =================
  const s1 = { ds: 'water_heat', st: {} };
  const s1St = () => (s1.st[s1.ds] ||= { pred: null, state: '', committed: false, revealed: false, K: 1, labels: {}, checked: null });

  function s1Pick(id) {
    s1.ds = id; dsButtons($('s1-ds'), id, s1Pick);
    const ds = D[id], st = s1St(), [a, b] = yRange(ds);
    const sl = $('s1-pred'); sl.min = a; sl.max = b; sl.step = 1;
    sl.value = st.pred ?? Math.round(ds.data[0].T); sl.disabled = st.committed;
    $('s1-state').value = st.state; $('s1-state').disabled = st.committed;
    $('s1-commit').disabled = st.committed;
    $('s1-k').value = st.K; $('s1-k-v').textContent = st.K;
    s1Update();
  }
  function s1Update() {
    const ds = D[s1.ds], st = s1St();
    $('s1-pred-v').textContent = `${$('s1-pred').value} ℃`;
    $('s1-cmp').classList.toggle('hidden', !st.committed);
    $('s1-seg-box').classList.toggle('hidden', !st.revealed);
    $('s1-reveal').classList.toggle('hidden', st.revealed);
    if (st.committed) {
      const f = P.linfit(ds.data.filter(p => p.t <= 3)), lin = f.a * PRED_T + f.b, act = P.at(ds.data, PRED_T);
      $('s1-cmp-body').innerHTML = `
        <div class="flex justify-between"><span class="text-violet-700 font-bold">◆ 내 예측</span><span class="mono">${st.pred} ℃ · ${esc(st.state || '-')}</span></div>
        <div class="flex justify-between"><span class="text-slate-600 font-bold">— 직선(선형 회귀) 예측</span><span class="mono">${f1(lin)} ℃</span></div>
        <div class="text-[11px] text-slate-500">처음 3분의 기울기: ${f1(f.a)} ℃/분 → 이 기울기가 계속된다고 보면 13분에 ${f1(lin)} ℃이다.</div>
        ${st.revealed ? `<div class="flex justify-between pt-1 border-t border-slate-100"><span class="text-emerald-700 font-bold">● 실제 측정</span><span class="mono">${f1(act.T)} ℃ · ${P.PHASE_KO[act.phase]}</span></div>
        <div class="text-[11px] text-slate-600">직선 예측과 실제의 차이: <b class="mono">${f1(Math.abs(lin - act.T))} ℃</b>. 그래프가 어디서 꺾였는지 아래에서 AI로 찾아 보자.</div>` : ''}`;
    }
    if (st.revealed) s1Segments();
    s1Draw();
  }
  function s1Segments() {
    const ds = D[s1.ds], st = s1St();
    const r = P.segment(ds.data, st.K);
    st.segs = r.segs;
    $('s1-err').innerHTML = `평균 오차 <b class="mono">${f1(Math.sqrt(r.sse / ds.data.length))} ℃</b>`;
    const opts = Object.entries(P.SEG_LABELS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    $('s1-seg').innerHTML = r.segs.map((s, i) => {
      const flat = Math.abs(s.slope) < 0.5;
      const res = st.checked && st.checked.K === st.K ? (st.checked.ok[i] ? '<span class="text-emerald-700 font-bold">✓</span>' : '<span class="text-rose-600 font-bold">✗</span>') : '';
      return `<tr><td class="py-1.5 px-2 text-center font-bold">${i + 1}</td><td class="px-2 text-center mono">${s.t0} ~ ${s.t1}</td><td class="px-2 text-center mono">${s.slope >= 0 ? '+' : ''}${s.slope.toFixed(2)}</td>
        <td class="px-2 text-center">${flat ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">평탄 · 상태 변화 후보</span>' : s.slope > 0 ? '온도 오름' : '온도 내림'}</td>
        <td class="px-2 py-1"><select data-seg="${i}" class="w-full min-w-[16rem] px-2 py-1 rounded-lg border border-slate-300 bg-white"><option value="">고르기</option>${opts}</select></td><td class="px-2 text-center">${res}</td></tr>`;
    }).join('');
    $('s1-seg').querySelectorAll('select').forEach(sel => {
      sel.value = st.labels[`${st.K}:${sel.dataset.seg}`] || '';
      sel.onchange = () => { st.labels[`${st.K}:${sel.dataset.seg}`] = sel.value; };
    });
  }
  function s1Draw() {
    if (curTab !== 1) return;
    const ds = D[s1.ds], st = s1St(), [a, b] = yRange(ds), tEnd = ds.data[ds.data.length - 1].t;
    const shown = st.revealed ? ds.data : ds.data.filter(p => p.t <= 3);
    const o = { xMin: 0, xMax: tEnd, yMin: a, yMax: b, xLabel: '시간(분)', yLabel: '온도(℃)', series: [], shades: [], vlines: [], marks: [], hlines: [] };
    o.vlines.push({ x: 3, color: '#64748b', label: '여기까지 보고 예측' }, { x: PRED_T, color: '#7c3aed', label: '13분' });
    if (ds.mode === 'cool') o.hlines.push({ y: -18, color: '#0369a1', label: '냉동실 -18 ℃' });
    if (!st.revealed) o.shades.push({ x0: 3, x1: tEnd, color: 'rgba(148,163,184,.12)', label: '  아직 보이지 않는 구간' });
    if (st.revealed && st.segs) {
      const pal = ['rgba(14,165,233,.10)', 'rgba(249,115,22,.12)', 'rgba(139,92,246,.12)', 'rgba(16,185,129,.12)', 'rgba(236,72,153,.10)'];
      st.segs.forEach((s, i) => {
        o.shades.push({ x0: i ? (st.segs[i - 1].t1 + s.t0) / 2 : 0, x1: i < st.segs.length - 1 ? (s.t1 + st.segs[i + 1].t0) / 2 : tEnd, color: pal[i % 5], label: `구간 ${i + 1}` });
        o.series.push({ type: 'line', pts: [{ x: s.t0, y: s.slope * s.t0 + s.b }, { x: s.t1, y: s.slope * s.t1 + s.b }], color: '#0f172a', width: 2.5 });
      });
      st.segs.slice(1).forEach(s => o.vlines.push({ x: s.t0 - 0.25, color: '#f59e0b', dash: [2, 2] }));
    }
    o.series.unshift({ pts: shown.map(p => ({ x: p.t, y: p.T })), color: ds.color, r: 3 });
    if (st.committed) {
      const f = P.linfit(ds.data.filter(p => p.t <= 3));
      o.series.push({ type: 'line', pts: [{ x: 0, y: f.b }, { x: PRED_T, y: f.a * PRED_T + f.b }], color: '#64748b', dash: [6, 4], width: 2 });
      o.marks.push({ x: PRED_T, y: st.pred, color: '#7c3aed', shape: 'diamond', label: '내 예측' });
      if (st.revealed) o.marks.push({ x: PRED_T, y: P.at(ds.data, PRED_T).T, color: '#059669', label: '실제', align: 'left', dy: 16 });
    } else {
      o.marks.push({ x: PRED_T, y: Number($('s1-pred').value), color: 'rgba(124,58,237,.45)', shape: 'diamond', label: '?' });
    }
    chart($('s1-chart'), o);
    $('s1-legend').innerHTML = `<span><b style="color:${ds.color}">●</b> 측정값</span><span><b class="text-violet-600">◆</b> 내 예측</span><span class="text-slate-500">- - 직선(선형 회귀) 예측</span>${st.revealed ? '<span>━ 구간별 직선(AI 변화점 탐지)</span>' : ''}`;
  }
  $('s1-pred').oninput = () => { s1Update(); };
  $('s1-commit').onclick = () => {
    const st = s1St();
    if (!$('s1-state').value) { alert('13분일 때 물질의 상태도 골라 주세요.'); return; }
    st.pred = Number($('s1-pred').value); st.state = $('s1-state').value; st.committed = true;
    s1Pick(s1.ds);
  };
  $('s1-reveal').onclick = () => { const st = s1St(); st.revealed = true; st.K = 1; $('s1-k').value = 1; $('s1-k-v').textContent = 1; s1Update(); };
  $('s1-k').oninput = () => { const st = s1St(); st.K = Number($('s1-k').value); $('s1-k-v').textContent = st.K; s1Update(); };
  $('s1-auto').onclick = () => { const st = s1St(), r = P.recommendK(D[s1.ds].data); st.K = r.best; st.recK = r.best; $('s1-k').value = r.best; $('s1-k-v').textContent = r.best; s1Update(); $('s1-check-msg').textContent = `AI 추천: 구간 ${r.best}개 (구간 수별 평균 오차 ${r.rmse.map(x => f1(x)).join(' → ')} ℃)`; };
  $('s1-check').onclick = async () => {
    const ds = D[s1.ds], st = s1St();
    const picks = st.segs.map((_, i) => st.labels[`${st.K}:${i}`] || '');
    if (picks.some(x => !x)) { $('s1-check-msg').textContent = '모든 구간에 입자모형 설명을 골라 주세요.'; return; }
    const ok = st.segs.map((s, i) => picks[i] === s.truth);
    st.checked = { K: st.K, ok };
    s1Segments(); s1Draw();
    const n = ok.filter(Boolean).length;
    const hasFlat = st.segs.some(s => Math.abs(s.slope) < 0.5);
    $('s1-check-msg').innerHTML = `${n}/${ok.length} 맞음. ${n === ok.length ? (hasFlat ? '온도가 일정한 구간을 상태 변화로 잘 연결했다.' : '이 데이터에는 평탄 구간이 없다. 이 물질은 이 실험 온도 범위에서 상태가 변하지 않았다.') : '✗ 표시된 구간을 다시 생각해 보자. 기울기가 0에 가까운지, 온도가 오르는지 내리는지 본다.'}`;
    const act = P.at(ds.data, PRED_T), f = P.linfit(ds.data.filter(p => p.t <= 3));
    try {
      await App.save('act1', { ds: s1.ds, pred_T: st.pred, pred_state: st.state, lin_T: f.a * PRED_T + f.b, actual_T: act.T, actual_phase: P.PHASE_KO[act.phase], K: st.K, rec_K: st.recK ?? null, correct: n, total: ok.length, picks });
      $('s1-check-msg').innerHTML += ' <span class="text-emerald-700">💾 저장됨</span>';
      App.onDone(1);
    } catch (e) { $('s1-check-msg').innerHTML += ` <span class="text-rose-600">저장 실패: ${esc(e.message)}</span>`; }
  };

  // ================= 2. 배운 것만 아는 AI =================
  const MISSIONS = [
    { id: 'M1', title: '가열로 배워 냉동실 예측', train: ['water_heat'], target: 'water_freeze',
      q: '가열 데이터로만 배운 AI가 냉동실 온도를 크게 틀린 까닭은 무엇일까?',
      opts: ['가열 데이터에는 온도가 내려가는 경우(열 방출)가 하나도 없어서', 'AI의 계산이 너무 느려서', '냉동실 데이터에 잡음이 많아서'], ans: 0,
      why: '열을 흡수하는 데이터만 배운 AI는 "온도가 20 ℃면 오른다"는 규칙만 안다. 열을 내보내는 냉동실 상황은 배운 적이 없는 새로운 분포(도메인)라서 예측이 실패한다.' },
    { id: 'M2', title: '물로 배워 에탄올 가열 예측', train: ['water_heat'], target: 'ethanol_heat',
      q: 'AI가 에탄올도 100 ℃ 가까이 오른다고 예측한 까닭은 무엇일까?',
      opts: ['물이 100 ℃에서 끓는 것만 배워서, 물질마다 끓는점이 다르다는 것을 모르기 때문', '에탄올이 물보다 열을 더 잘 흡수해서', '가열 시간이 짧아서'], ans: 0,
      why: '끓는점은 물질의 특성이다. 물(100 ℃) 데이터만 배운 AI는 에탄올이 78 ℃에서 끓으며 온도가 멈추는 것을 알 수 없다.' },
    { id: 'M3', title: '물로 배워 에탄올 냉동실 예측', train: ['water_freeze'], target: 'ethanol_freeze',
      q: 'AI가 에탄올도 0 ℃에서 언다고(온도가 멈춘다고) 예측한 까닭은 무엇일까?',
      opts: ['물 데이터에서 0 ℃에 온도가 멈추는 것을 배웠고, 에탄올의 어는점(-114 ℃)은 배운 적이 없어서', '냉동실 온도가 0 ℃라서', '에탄올이 물보다 천천히 식어서'], ans: 0,
      why: '물은 0 ℃에서 얼며 열을 내보내는 동안 온도가 일정하다. 에탄올은 어는점이 -114 ℃라 냉동실에서는 얼지 않고 계속 식는다. AI는 물의 규칙을 에탄올에 그대로 옮겨 오판했다.' },
    { id: 'M4', title: '에탄올 데이터로 다시 학습', train: ['ethanol_freeze'], target: 'ethanol_freeze',
      q: '다시 학습시켰더니 오차가 크게 줄어든 까닭은 무엇일까?',
      opts: ['예측할 물질과 같은 물질, 같은 조건의 실측 데이터로 다시 학습했기 때문', 'AI가 스스로 에탄올의 어는점을 계산해 냈기 때문', '데이터를 더 적게 썼기 때문'], ans: 0,
      why: '물질마다 상태 변화 온도와 출입하는 열에너지가 다르므로, 그 물질의 실측 데이터로 모델을 다시 학습(보정)해야 한다. 같은 데이터로 확인했으니 새 실험에서도 맞는지는 따로 확인해야 한다는 점도 기억하자.' },
    { id: 'M5', title: '도전: 가열+냉각 섞어 배우기', train: ['water_heat', 'water_freeze'], target: 'water_freeze',
      q: '가열과 냉동실 데이터를 모두 배웠는데도 냉동실 예측이 틀린 까닭은 무엇일까?',
      opts: ['AI가 온도만 보고 판단해서, 지금 가열 중인지 냉각 중인지 구분할 정보가 없기 때문', '데이터가 너무 많아서', '물은 원래 예측할 수 없어서'], ans: 0,
      why: '20 ℃라는 같은 온도에서 가열 데이터는 "오른다", 냉각 데이터는 "내린다"고 알려 준다. 입력에 "열을 흡수하는지 내보내는지"라는 정보가 없으면 AI는 둘을 구분하지 못한다. 어떤 정보를 입력으로 줄지가 중요하다.' }
  ];
  const s2 = { train: new Set(['water_heat']), target: 'water_freeze', model: null, pred: null, mission: 'M1', done: new Set() };

  function s2Render() {
    $('s2-missions').innerHTML = MISSIONS.map(m => `<button data-m="${m.id}" class="text-left p-3 rounded-xl border-2 ${s2.mission === m.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'}">
      <div class="text-[11px] font-bold ${s2.done.has(m.id) ? 'text-emerald-700' : 'text-slate-500'}">${m.id}${s2.done.has(m.id) ? ' ✓ 완료' : ''}</div>
      <div class="text-sm font-bold">${m.title}</div>
      <div class="text-[11px] text-slate-500 mt-0.5">${m.train.map(x => D[x].name).join(' + ')} → ${D[m.target].name}</div></button>`).join('');
    $('s2-missions').querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
      const m = MISSIONS.find(x => x.id === b.dataset.m);
      s2.mission = m.id; s2.train = new Set(m.train); s2.target = m.target; s2.model = null; s2.pred = null;
      $('s2-q').classList.add('hidden'); s2Render();
    });
    $('s2-train').innerHTML = Object.values(D).map(d => `<label class="flex items-center gap-2"><input type="checkbox" value="${d.id}" ${s2.train.has(d.id) ? 'checked' : ''}><span style="color:${d.color}" class="font-bold">${d.name}</span></label>`).join('');
    $('s2-train').querySelectorAll('input').forEach(c => c.onchange = () => { c.checked ? s2.train.add(c.value) : s2.train.delete(c.value); s2.model = null; s2.pred = null; s2.mission = s2Match(); s2Render(); });
    $('s2-target').innerHTML = Object.values(D).map(d => `<label class="flex items-center gap-2"><input type="radio" name="s2t" value="${d.id}" ${s2.target === d.id ? 'checked' : ''}><span style="color:${d.color}" class="font-bold">${d.name}</span></label>`).join('');
    $('s2-target').querySelectorAll('input').forEach(c => c.onchange = () => { s2.target = c.value; s2.pred = null; s2.mission = s2Match(); s2Render(); });
    $('s2-predict').disabled = !s2.model;
    s2DrawRule(); s2DrawPred();
  }
  function s2Match() {
    const m = MISSIONS.find(m => m.target === s2.target && m.train.length === s2.train.size && m.train.every(x => s2.train.has(x)));
    return m ? m.id : null;
  }
  function s2DrawRule() {
    if (curTab !== 2) return;
    const series = s2.model ? Object.values(D).filter(d => s2.model.ids.includes(d.id)).map(d => ({ pts: s2.model.pairs.filter(p => p.from === d.id).map(p => ({ x: p.T, y: p.rate })), color: d.color, r: 3 })) : [];
    chart($('s2-rule'), { xMin: -25, xMax: 110, yMin: -8, yMax: 14, xLabel: '지금 온도(℃)', yLabel: '1분 동안 온도 변화(℃/분)', series, shades: s2.model ? [] : [{ x0: -25, x1: 110, color: 'rgba(148,163,184,.08)', label: '  아직 학습하지 않음' }] });
  }
  function s2DrawPred() {
    if (curTab !== 2) return;
    const d = D[s2.target];
    const vals = d.data.map(p => p.T).concat(s2.pred ? s2.pred.map(p => p.T) : []);
    const yMin = Math.min(d.mode === 'heat' ? 0 : -25, Math.floor(Math.min(...vals) / 10) * 10);
    const yMax = Math.max(d.mode === 'heat' ? 120 : 25, Math.ceil((Math.max(...vals) + 5) / 10) * 10);
    const series = [{ pts: d.data.map(p => ({ x: p.t, y: p.T })), color: d.color, r: 3 }];
    if (s2.pred) series.push({ type: 'line', pts: s2.pred.map(p => ({ x: p.t, y: p.T })), color: '#4f46e5', dash: [6, 4], width: 2.5 });
    chart($('s2-pred'), { xMin: 0, xMax: d.data[d.data.length - 1].t, yMin, yMax, xLabel: '시간(분)', yLabel: '온도(℃)', series, hlines: d.mode === 'cool' ? [{ y: -18, color: '#0369a1', label: '냉동실 -18 ℃' }] : [] });
  }
  $('s2-learn').onclick = () => {
    if (!s2.train.size) { alert('학습 데이터를 하나 이상 골라 주세요.'); return; }
    s2.model = P.trainRule([...s2.train]); s2.pred = null; $('s2-mae').innerHTML = `<span class="text-indigo-700 font-bold">학습 완료:</span> 기억 ${s2.model.pairs.length}개`; s2Render();
  };
  $('s2-predict').onclick = async () => {
    const d = D[s2.target];
    s2.pred = P.rollout(s2.model, d.data[0].T, d.data[d.data.length - 1].t);
    const mae = P.mae(s2.pred, d.data);
    const same = s2.model.ids.includes(s2.target);
    $('s2-mae').innerHTML = `평균 오차 <b class="mono text-lg ${mae > 5 ? 'text-rose-600' : 'text-emerald-700'}">${f1(mae)} ℃</b> ${mae > 5 ? '— AI 예측이 크게 빗나갔다.' : '— 실제와 거의 맞다.'}${same ? '<div class="text-[11px] text-slate-500">학습에 쓴 데이터로 다시 확인한 것이므로, 새로 한 실험에서도 맞는지는 따로 확인해야 한다.</div>' : ''}`;
    s2DrawPred();
    const m = MISSIONS.find(x => x.id === s2.mission), base = { mission: s2.mission, train: [...s2.train], target: s2.target, mae };
    const q = $('s2-q');
    if (!m) { q.classList.add('hidden'); App.save('act2', base).catch(() => {}); return; }
    q.classList.remove('hidden');
    q.innerHTML = `<div class="text-sm font-bold text-amber-900">${m.id}. ${esc(m.q)}</div>
      <div class="space-y-1.5">${m.opts.map((o, i) => `<label class="flex items-start gap-2 text-sm"><input type="radio" name="s2c" value="${i}" class="mt-1"><span>${esc(o)}</span></label>`).join('')}</div>
      <button id="s2-ans" class="px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold">답 확인하고 저장</button><div id="s2-why" class="text-sm"></div>`;
    $('s2-ans').onclick = async () => {
      const c = q.querySelector('input[name=s2c]:checked');
      if (!c) { $('s2-why').textContent = '답을 골라 주세요.'; return; }
      const ok = Number(c.value) === m.ans;
      $('s2-why').innerHTML = `<p class="${ok ? 'text-emerald-800' : 'text-rose-700'} font-bold mt-1">${ok ? '맞다!' : '다시 생각해 보자.'}</p>${ok ? `<p class="text-slate-700 mt-1 leading-relaxed">${esc(m.why)}</p>` : ''}`;
      try {
        await App.save('act2', { ...base, choice: m.opts[Number(c.value)], choice_ok: ok });
        if (ok) { s2.done.add(m.id); s2Render(); if (['M1', 'M2', 'M3', 'M4'].every(x => s2.done.has(x))) App.onDone(2); }
        $('s2-why').innerHTML += '<span class="text-[11px] text-emerald-700">💾 저장됨</span>';
      } catch (e) { $('s2-why').innerHTML += `<span class="text-[11px] text-rose-600">저장 실패: ${esc(e.message)}</span>`; }
    };
  };
  App.restoreMissions = (ids) => { ids.forEach(i => s2.done.add(i)); s2Render(); };

  // ================= 3. AI 외삽 vs 입자모형 =================
  const s3 = { ds: 'water_heat', st: {} };
  const s3St = () => (s3.st[s3.ds] ||= { revealed: false, clicks: [], tSel: null });
  const s3Lin = () => P.linfit(D[s3.ds].data.filter(p => p.t <= 3));

  function s3Pick(id) {
    s3.ds = id; dsButtons($('s3-ds'), id, s3Pick);
    const ds = D[id], f = s3Lin(), T13 = f.a * PRED_T + f.b, st = s3St();
    $('s3-ai').innerHTML = `<div class="text-[11px] text-amber-300 font-bold">🤖 AI 예측 (처음 3분 데이터로 그은 직선을 늘림)</div>
      <div class="mt-1">기울기 <b class="mono">${f1(f.a)} ℃/분</b>이 계속된다면 → 13분 온도 <b class="mono text-amber-300 text-lg">${f1(T13)} ℃</b>, 상태: <b class="text-amber-300">${P.stateAt(ds, T13)}</b></div>
      <div class="text-[11px] text-slate-400 mt-1">${P.SUBSTANCE[ds.substance]}의 녹는점 ${ds.mp} ℃, 끓는점 ${ds.bp} ℃를 기준으로 상태를 판정했다.</div>`;
    $('s3-reveal').classList.toggle('hidden', st.revealed);
    $('s3-play').disabled = !st.revealed;
    $('s3-hint').textContent = st.revealed ? '그래프에서 AI 예측과 실제가 벌어진 곳을 눌러 보자.' : '';
    s3Draw(); s3Sim.set(st.tSel ?? 0);
  }
  function s3Draw() {
    if (curTab !== 3) return;
    const ds = D[s3.ds], st = s3St(), f = s3Lin(), [a, b] = yRange(ds), tEnd = ds.data[ds.data.length - 1].t;
    const shown = st.revealed ? ds.data : ds.data.filter(p => p.t <= 3);
    const o = { xMin: 0, xMax: tEnd, yMin: a, yMax: b, xLabel: '시간(분)', yLabel: '온도(℃)', series: [], shades: [], vlines: [{ x: 3, color: '#64748b', label: 'AI 입력 끝' }, { x: PRED_T, color: '#d97706', label: '13분' }], marks: [], hlines: [] };
    if (ds.mode === 'cool') o.hlines.push({ y: -18, color: '#0369a1', label: '냉동실 -18 ℃' });
    if (st.revealed) {
      // AI와 실제의 차이가 5 ℃ 넘는 구간을 칠한다
      let s0 = null;
      ds.data.forEach((p, i) => {
        const gap = Math.abs(f.a * p.t + f.b - p.T) > 5;
        if (gap && s0 === null) s0 = p.t;
        if ((!gap || i === ds.data.length - 1) && s0 !== null) { o.shades.push({ x0: s0, x1: gap ? p.t : p.t - 0.5, color: 'rgba(244,63,94,.10)', label: ' AI와 실제가 어긋남', textColor: '#be123c' }); s0 = null; }
      });
      const lat = ds.data.filter(p => p.phase === 'LG' || p.phase === 'LS');
      if (lat.length) o.shades.push({ x0: lat[0].t, x1: lat[lat.length - 1].t, color: 'rgba(139,92,246,.0)' });
    }
    o.series.push({ pts: shown.map(p => ({ x: p.t, y: p.T })), color: ds.color, r: 3 });
    o.series.push({ type: 'line', pts: [{ x: 0, y: f.b }, { x: st.revealed ? tEnd : PRED_T, y: f.a * (st.revealed ? tEnd : PRED_T) + f.b }], color: '#d97706', dash: [7, 4], width: 2.5 });
    o.marks.push({ x: PRED_T, y: f.a * PRED_T + f.b, color: '#d97706', label: 'AI 예측', shape: 'diamond' });
    if (st.revealed) {
      o.marks.push({ x: PRED_T, y: P.at(ds.data, PRED_T).T, color: '#059669', label: '실제', align: 'left', dy: 16 });
      if (st.tSel !== null) o.vlines.push({ x: st.tSel, color: '#0f172a', dash: [], label: `${st.tSel}분` });
    }
    chart($('s3-chart'), o);
  }
  function s3Select(t) {
    const ds = D[s3.ds], st = s3St(), p = P.at(ds.data, t);
    st.tSel = p.t;
    if (!st.clicks.includes(p.t)) st.clicks.push(p.t);
    s3Draw(); s3Sim.set(p.t);
    const latent = ds.data.some(q => q.phase === 'LG' || q.phase === 'LS');
    const hit = latent ? (p.phase === 'LG' || p.phase === 'LS') : Math.abs(s3Lin().a * p.t + s3Lin().b - p.T) > 5;
    if (hit) { st.latent = true; $('s3-hint').innerHTML = latent ? '<b class="text-indigo-700">잠열 구간을 찾았다.</b> 오른쪽 에너지 막대가 어디로 가는지 보자.' : '<b class="text-indigo-700">어긋난 곳을 찾았다.</b> 에탄올은 여기서 상태가 변하지 않는다. 직선이 빗나간 다른 까닭을 생각해 보자.'; }
  }
  $('s3-chart').addEventListener('click', (e) => {
    const st = s3St(); if (!st.revealed) return;
    const r = e.currentTarget.getBoundingClientRect(), t = e.currentTarget._inv(e.clientX - r.left);
    if (t < 0 || t > D[s3.ds].data[D[s3.ds].data.length - 1].t + 0.5) return;
    s3Stop(); s3Select(t);
  });
  $('s3-reveal').onclick = () => { s3St().revealed = true; s3Pick(s3.ds); };
  let playTimer = null;
  function s3Stop() { if (playTimer) { clearInterval(playTimer); playTimer = null; $('s3-play').textContent = '▶ 시간 따라 재생'; } }
  $('s3-play').onclick = () => {
    if (playTimer) { s3Stop(); return; }
    const d = D[s3.ds].data; let i = 0;
    $('s3-play').textContent = '■ 멈춤';
    playTimer = setInterval(() => { if (i >= d.length || curTab !== 3) { s3Stop(); return; } s3Select(d[i].t); i++; }, 450);
  };
  function s3Payload() {
    const ds = D[s3.ds], st = s3St(), f = s3Lin(), T13 = f.a * PRED_T + f.b, act = P.at(ds.data, PRED_T);
    return { ds: s3.ds, ai_T: T13, ai_state: P.stateAt(ds, T13), actual_T: act.T, actual_phase: P.PHASE_KO[act.phase], clicks: st.clicks.slice(-20), latent_clicked: Boolean(st.latent), explanation: $('s3-exp').value.trim() };
  }
  $('s3-save').onclick = async () => {
    const st = s3St();
    if (!st.revealed) { $('s3-msg').textContent = '먼저 실제 측정값과 비교해 보자.'; return; }
    if ($('s3-exp').value.trim().length < 10) { $('s3-msg').textContent = '설명을 10자 이상 써 주세요.'; return; }
    try { const pl = s3Payload(); await App.save('act3', pl); st.lastSaved = JSON.stringify(pl); $('s3-msg').textContent = '💾 저장됨'; if (st.latent) App.onDone(3); }
    catch (e) { $('s3-msg').textContent = `저장 실패: ${e.message}`; }
  };
  $('s3-tofb').onclick = async () => {
    const t = $('s3-exp').value.trim();
    if (t.length < 10) { $('s3-msg').textContent = '설명을 10자 이상 써 주세요.'; return; }
    const st = s3St(), pl = s3Payload();
    if (st.revealed && st.lastSaved !== JSON.stringify(pl)) { try { await App.save('act3', pl); st.lastSaved = JSON.stringify(pl); if (st.latent) App.onDone(3); } catch (_) {} }
    showTab(4); App.gotoFeedback?.(3, `[${D[s3.ds].name}] ${t}`);
  };

  // ---------- 입자모형 시뮬레이션 ----------
  const s3Sim = (() => {
    const cv = $('s3-sim'), N = 40;
    let parts = [], state = null, raf = null;
    const COLS = 8;
    function home(i) { const c = i % COLS, r = Math.floor(i / COLS); return { x: 0.5 + (c - (COLS - 1) / 2) * 0.085, y: 0.9 - r * 0.075 }; }
    function init() { parts = Array.from({ length: N }, (_, i) => { const h = home(i); return { x: h.x + (Math.random() - .5) * .05, y: h.y - Math.random() * .05, vx: Math.random() - .5, vy: Math.random() - .5, ph: Math.random() * 6.28 }; }); }
    function set(t) {
      const ds = D[s3.ds], p = P.at(ds.data, t);
      let nS = 0, nG = 0;
      if (p.phase === 'S') nS = N;
      if (p.phase === 'LS') nS = Math.round(N * p.frac);
      if (p.phase === 'LG') nG = Math.max(2, Math.round(N * p.frac));
      const prev = state?.ds === s3.ds ? state : null;
      state = { ds: s3.ds, t: p.t, T: p.T, phase: p.phase, frac: p.frac, nS, nG, mode: ds.mode };
      if (!prev) init();
      $('s3-time').textContent = `${p.t}분 · ${f1(p.T)} ℃ · ${P.PHASE_KO[p.phase]}`;
      const latent = p.phase === 'LG' || p.phase === 'LS';
      $('s3-bar-k').style.width = latent ? '4%' : '100%';
      $('s3-bar-p').style.width = latent ? '100%' : '0%';
      let txt;
      if (p.phase === 'L' && ds.mode === 'heat') txt = '<b>열 흡수 → 입자 운동이 빨라진다.</b> 흡수한 열에너지가 입자의 운동 에너지를 늘려 온도가 오른다. 이 구간에서는 AI의 직선 예측이 잘 맞는다.';
      else if (p.phase === 'LG') txt = `<b>끓는 중(기화): 1기압에서 온도 ${ds.bp} ℃로 일정.</b> 계속 흡수하는 열에너지가 입자 운동을 빠르게 하지 않고, 입자 사이 인력을 끊어 기체로 떼어 내는 데 쓰인다. 그래서 온도가 오르지 않고, 직선 예측은 빗나간다.`;
      else if (p.phase === 'L') txt = `<b>열 방출 → 입자 운동이 느려진다.</b> 냉동실로 열에너지를 빼앗겨 운동 에너지가 줄고 온도가 내려간다.${ds.substance === 'ethanol' && p.T < -8 ? ' 냉동실 온도(-18 ℃)에 가까워질수록 온도 차가 작아져 열이 천천히 빠져나가므로 그래프가 완만해진다. 에탄올은 -114 ℃가 되어야 얼므로 여기서는 계속 액체이다.' : ''}`;
      else if (p.phase === 'LS') txt = '<b>어는 중(응고): 1기압에서 온도 0 ℃로 일정.</b> 입자들이 서로 끌어당겨 규칙적으로 배열되면서 열에너지를 내보낸다. 빼앗기는 열은 배열이 바뀌며 나오는 열로 채워져 운동이 느려지지 않으므로 온도가 일정하고, 직선 예측은 빗나간다.';
      else txt = '<b>고체 상태로 열 방출 → 제자리 진동이 약해진다.</b> 모두 언 뒤에는 다시 운동 에너지가 줄어 온도가 내려간다.';
      $('s3-desc').innerHTML = txt;
      ensure();
    }
    function ensure() { if (!raf && curTab === 3) raf = requestAnimationFrame(step); }
    function step() {
      raf = null; if (curTab !== 3 || !state) return;
      const { ctx, w, h } = setupCanvas(cv);
      const speed = Math.sqrt(Math.max(30, state.T + 273) / 293);
      const box = { x0: 22, y0: 16, x1: w - 22, y1: h - 18 };
      const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
      const surf = 0.42; // 액체 표면 높이(위에서부터 비율)
      ctx.clearRect(0, 0, w, h);
      // 열 출입 화살표
      ctx.font = 'bold 10px Pretendard, sans-serif'; ctx.textAlign = 'center';
      const heat = state.mode === 'heat';
      ctx.fillStyle = heat ? '#dc2626' : '#2563eb'; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 2;
      [0.25, 0.5, 0.75].forEach(fx => {
        const x = box.x0 + bw * fx;
        ctx.beginPath();
        if (heat) { ctx.moveTo(x, h - 2); ctx.lineTo(x, box.y1 + 3); ctx.moveTo(x - 4, box.y1 + 7); ctx.lineTo(x, box.y1 + 3); ctx.lineTo(x + 4, box.y1 + 7); }
        else { ctx.moveTo(box.x0 - 3, box.y0 + bh * fx); ctx.lineTo(box.x0 - 18, box.y0 + bh * fx); ctx.moveTo(box.x1 + 3, box.y0 + bh * fx); ctx.lineTo(box.x1 + 18, box.y0 + bh * fx); }
        ctx.stroke();
      });
      ctx.fillText(heat ? '열 흡수 ↑' : '← 열 방출 →', heat ? box.x0 + bw * 0.375 : w / 2, heat ? h - 3 : 11);
      // 대기압 표시: 뚜껑이 열린 용기라 압력이 1기압으로 유지됨(따로 지도하지 않고 화면에만 보임)
      ctx.save();
      ctx.fillStyle = '#64748b'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1;
      ctx.font = '10px Pretendard, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText('대기압 1기압 · 뚜껑 열림', box.x1, 11);
      [0.62, 0.72, 0.82, 0.92].forEach(fx => {
        const x = box.x0 + bw * fx;
        ctx.beginPath(); ctx.moveTo(x, 13); ctx.lineTo(x, box.y0 + 6); ctx.moveTo(x - 2.5, box.y0 + 3); ctx.lineTo(x, box.y0 + 6); ctx.lineTo(x + 2.5, box.y0 + 3); ctx.stroke();
      });
      ctx.restore();
      // 용기
      ctx.strokeStyle = '#475569'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(box.x0, box.y0); ctx.lineTo(box.x0, box.y1); ctx.lineTo(box.x1, box.y1); ctx.lineTo(box.x1, box.y0); ctx.stroke();
      if (state.nS < N) { ctx.fillStyle = 'rgba(14,165,233,.06)'; ctx.fillRect(box.x0 + 1, box.y0 + bh * surf, bw - 2, bh * (1 - surf) - 1); }
      // 입자 역할: 앞쪽 nS개 고체, 뒤쪽 nG개 기체
      const role = (i) => (i < state.nS ? 'S' : i >= N - state.nG ? 'G' : 'L');
      const pos = parts.map((p, i) => {
        const r = role(i);
        if (r === 'S') {
          const hm = home(i), amp = 0.006 * speed; p.ph += 0.35 * speed;
          p.x += (hm.x - p.x) * 0.15; p.y += (hm.y - p.y) * 0.15;
          return { x: p.x + Math.sin(p.ph) * amp, y: p.y + Math.cos(p.ph * 1.3) * amp, r };
        }
        const v = (r === 'G' ? 0.016 : 0.0045) * speed;
        p.vx += (Math.random() - .5) * 0.6; p.vy += (Math.random() - .5) * 0.6;
        const m = Math.hypot(p.vx, p.vy) || 1; p.vx /= m; p.vy /= m;
        p.x += p.vx * v; p.y += p.vy * v;
        const top = r === 'G' ? 0.03 : surf + 0.03;
        if (p.x < 0.04) { p.x = 0.04; p.vx = Math.abs(p.vx); } if (p.x > 0.96) { p.x = 0.96; p.vx = -Math.abs(p.vx); }
        if (p.y < top) { p.y = top + (r === 'L' ? 0.01 : 0); p.vy = Math.abs(p.vy); } if (p.y > 0.96) { p.y = 0.96; p.vy = -Math.abs(p.vy); }
        if (r === 'G' && p.y > surf + 0.05 && Math.random() < 0.02) p.vy = -Math.abs(p.vy); // 떠오르는 기체
        if (r === 'L' && state.nS > 0) { const solidTop = 0.9 - Math.ceil(state.nS / COLS) * 0.075; if (p.y > solidTop) { p.y = solidTop; p.vy = -Math.abs(p.vy); } }
        return { x: p.x, y: p.y, r };
      }).map(q => ({ ...q, X: box.x0 + q.x * bw, Y: box.y0 + q.y * bh }));
      // 인력 선
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
        const a = pos[i], b = pos[j]; if (a.r === 'G' || b.r === 'G') continue;
        const d = Math.hypot(a.X - b.X, a.Y - b.Y), lim = (a.r === 'S' && b.r === 'S') ? bw * 0.095 : bw * 0.11;
        if (d < lim) { ctx.strokeStyle = a.r === 'S' && b.r === 'S' ? 'rgba(37,99,235,.55)' : 'rgba(14,165,233,.25)'; ctx.lineWidth = a.r === 'S' && b.r === 'S' ? 1.6 : 1; ctx.beginPath(); ctx.moveTo(a.X, a.Y); ctx.lineTo(b.X, b.Y); ctx.stroke(); }
      }
      const col = { S: '#1d4ed8', L: '#0ea5e9', G: '#f97316' };
      pos.forEach(q => { ctx.fillStyle = col[q.r]; ctx.beginPath(); ctx.arc(q.X, q.Y, Math.max(4, bw * 0.022), 0, Math.PI * 2); ctx.fill(); });
      ctx.font = '10px Pretendard, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#334155';
      ctx.fillText(`● 고체 ${state.nS}  ● 액체 ${N - state.nS - state.nG}  ● 기체 ${state.nG}`, box.x0 + 4, box.y0 + 12);
      raf = requestAnimationFrame(step);
    }
    return { set, ensure };
  })();

  // ================= 시작 =================
  window.addEventListener('resize', () => { if (curTab === 0) drawIntro(); if (curTab === 1) s1Draw(); if (curTab === 2) { s2DrawRule(); s2DrawPred(); } if (curTab === 3) s3Draw(); });
  s1Pick('water_heat'); s2Render(); s3Pick('water_heat'); drawIntro();
  App.showTab = showTab;
})();
