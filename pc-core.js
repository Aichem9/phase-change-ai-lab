// 상태 변화 × AI 실습실 — 데이터 생성과 AI 모델 (브라우저·Node 공용)
(function (root) {
  // ---------- 1. 모의 센서 데이터 ----------
  // 일반적인 학교 실험 조건(시험관 10 mL, 가열판·물중탕, 가정용 냉동실 -18 ℃)을 본뜬 값에
  // 센서 잡음(±0.2 ℃ 안팎)을 넣었다. 같은 씨앗값을 쓰므로 모든 학생이 같은 '실측' 데이터를 본다.
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  const noise = (r, a) => (r() + r() + r() - 1.5) * a;

  // 각 점: t(분), T(℃), phase: 'L'(액체) | 'S'(고체) | 'LG'(끓는 중) | 'LS'(어는 중), frac(변화된 비율 0~1), seg(정답 구간 이름)
  function makeWaterHeat() {
    const r = rng(11), out = [];
    const T0 = 20, Tinf = 200, tau = 18, tb = -tau * Math.log(1 - (100 - T0) / (Tinf - T0));
    for (let t = 0; t <= 16.001; t += 0.5) {
      let T, phase, frac = 0, seg;
      if (t < tb) { T = Tinf - (Tinf - T0) * Math.exp(-t / tau); phase = 'L'; seg = 'L_up'; }
      else { T = 100; phase = 'LG'; frac = Math.min(1, (t - tb) / 30); seg = 'boil'; }
      out.push({ t: +t.toFixed(2), T: +(T + noise(r, 0.35)).toFixed(1), phase, frac, seg });
    }
    return out;
  }
  function makeEthanolHeat() {
    const r = rng(23), out = [];
    const T0 = 20, Tinf = 150, tau = 10.8, tb = -tau * Math.log(1 - (78 - T0) / (Tinf - T0));
    for (let t = 0; t <= 16.001; t += 0.5) {
      let T, phase, frac = 0, seg;
      if (t < tb) { T = Tinf - (Tinf - T0) * Math.exp(-t / tau); phase = 'L'; seg = 'L_up'; }
      else { T = 78; phase = 'LG'; frac = Math.min(1, (t - tb) / 20); seg = 'boil'; }
      out.push({ t: +t.toFixed(2), T: +(T + noise(r, 0.35)).toFixed(1), phase, frac, seg });
    }
    return out;
  }
  function makeWaterFreeze() {
    const r = rng(37), out = [];
    const Tf = -18, T0 = 20, tau = 9.4;
    const tSuper = tau * Math.log((T0 - Tf) / (-3 - Tf)); // -3 ℃까지 과냉각되는 시각
    const tJump = tSuper + 0.5, tEnd = tJump + 13;          // 13분 동안 응고
    for (let t = 0; t <= 30.001; t += 0.5) {
      let T, phase, frac = 0, seg;
      if (t < tSuper + 1e-9) { T = Tf + (T0 - Tf) * Math.exp(-t / tau); phase = 'L'; seg = 'L_down'; }
      else if (t < tEnd) { T = 0; phase = 'LS'; frac = Math.min(1, (t - tSuper) / (tEnd - tSuper)); seg = 'freeze'; }
      else { T = Tf + 18 * Math.exp(-(t - tEnd) / (tau / 2)); phase = 'S'; frac = 1; seg = 'S_down'; }
      out.push({ t: +t.toFixed(2), T: +(T + noise(r, 0.3)).toFixed(1), phase, frac, seg });
    }
    // 과냉각 표시: 0 ℃ 아래로 내려간 액체 구간
    out.forEach(p => { if (p.phase === 'L' && p.T < -0.4) p.supercool = true; });
    return out;
  }
  function makeEthanolFreeze() {
    const r = rng(41), out = [];
    const Tf = -18, T0 = 20, tau = 6;
    for (let t = 0; t <= 30.001; t += 0.5) {
      const T = Tf + (T0 - Tf) * Math.exp(-t / tau);
      out.push({ t: +t.toFixed(2), T: +(T + noise(r, 0.3)).toFixed(1), phase: 'L', frac: 0, seg: 'L_down' });
    }
    return out;
  }

  const DATASETS = {
    water_heat:    { id: 'water_heat',    name: '물 · 가열',        sub: '열 흡수', substance: 'water',   mode: 'heat', mp: 0,    bp: 100,  color: '#dc2626', data: makeWaterHeat() },
    ethanol_heat:  { id: 'ethanol_heat',  name: '에탄올 · 가열(물중탕)', sub: '열 흡수', substance: 'ethanol', mode: 'heat', mp: -114, bp: 78,   color: '#ea580c', data: makeEthanolHeat() },
    water_freeze:  { id: 'water_freeze',  name: '물 · 냉동실',      sub: '열 방출', substance: 'water',   mode: 'cool', mp: 0,    bp: 100,  color: '#2563eb', data: makeWaterFreeze() },
    ethanol_freeze:{ id: 'ethanol_freeze',name: '에탄올 · 냉동실',  sub: '열 방출', substance: 'ethanol', mode: 'cool', mp: -114, bp: 78,   color: '#0891b2', data: makeEthanolFreeze() }
  };
  const SUBSTANCE = { water: '물', ethanol: '에탄올' };

  // 구간 설명(입자모형) 보기
  const SEG_LABELS = {
    L_up:   '액체 상태로 온도가 오른다 — 입자 운동이 점점 빨라진다',
    boil:   '액체가 기체로 변한다(기화) — 온도가 일정하고, 흡수한 열에너지는 입자 사이 인력을 끊는 데 쓰인다',
    L_down: '액체 상태로 온도가 내려간다 — 입자 운동이 점점 느려진다',
    freeze: '액체가 고체로 변한다(응고) — 온도가 일정하고, 입자가 규칙적으로 배열되며 열에너지를 내보낸다',
    S_down: '고체 상태로 온도가 내려간다 — 제자리 진동이 점점 약해진다'
  };

  // ---------- 2. 단순 선형 회귀 (최소제곱) ----------
  function linfit(pts) {
    const n = pts.length;
    if (n < 2) return { a: 0, b: n ? pts[0].T : 0, sse: 0 };
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const p of pts) { sx += p.t; sy += p.T; sxx += p.t * p.t; sxy += p.t * p.T; }
    const d = n * sxx - sx * sx;
    const a = d === 0 ? 0 : (n * sxy - sx * sy) / d;
    const b = (sy - a * sx) / n;
    let sse = 0; for (const p of pts) sse += (p.T - (a * p.t + b)) ** 2;
    return { a, b, sse };
  }

  // ---------- 3. 변화점 탐지: 구간별 회귀 (동적 계획법으로 오차 제곱합 최소) ----------
  function segment(data, K, minLen = 3) {
    const n = data.length, INF = 1e18;
    const cost = Array.from({ length: n }, () => new Float64Array(n).fill(INF));
    for (let i = 0; i < n; i++) for (let j = i + minLen - 1; j < n; j++) cost[i][j] = linfit(data.slice(i, j + 1)).sse;
    const dp = Array.from({ length: K + 1 }, () => new Float64Array(n).fill(INF));
    const back = Array.from({ length: K + 1 }, () => new Int32Array(n).fill(-1));
    for (let j = 0; j < n; j++) dp[1][j] = cost[0][j];
    for (let k = 2; k <= K; k++) for (let j = 0; j < n; j++) for (let i = 1; i <= j; i++) {
      const v = dp[k - 1][i - 1] + cost[i][j];
      if (v < dp[k][j]) { dp[k][j] = v; back[k][j] = i; }
    }
    if (dp[K][n - 1] >= INF) return null;
    const cuts = []; let j = n - 1;
    for (let k = K; k >= 2; k--) { const i = back[k][j]; cuts.unshift(i); j = i - 1; }
    const starts = [0, ...cuts], segs = [];
    starts.forEach((s, idx) => {
      const e = idx + 1 < starts.length ? starts[idx + 1] - 1 : n - 1;
      const pts = data.slice(s, e + 1), f = linfit(pts);
      // 정답 구간 이름: 구간 안 점들의 다수결
      const cnt = {}; pts.forEach(p => { cnt[p.seg] = (cnt[p.seg] || 0) + 1; });
      const truth = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
      segs.push({ i0: s, i1: e, t0: pts[0].t, t1: pts[pts.length - 1].t, slope: f.a, b: f.b, sse: f.sse, truth });
    });
    return { segs, sse: dp[K][n - 1] };
  }
  // AI 추천 구간 수: 모든 구간의 직선이 실측값에서 평균 1 ℃(RMSE) 넘게 벗어나지 않을 때까지 구간을 하나씩 늘린다
  function recommendK(data, maxK = 5, tol = 1.0) {
    const n = data.length, sse = [];
    for (let k = 1; k <= maxK; k++) sse.push(segment(data, k).sse);
    const rmse = sse.map(e => Math.sqrt(e / n));
    let best = rmse.findIndex(r => r <= tol) + 1;
    if (best === 0) best = maxK;
    return { best, sse, rmse };
  }

  // ---------- 4. '온도 → 1분 동안의 온도 변화' 규칙을 배우는 AI (k-최근접 이웃 회귀) ----------
  // 학습: 데이터에서 (지금 온도, 다음 1분 동안 변한 온도) 쌍을 뽑아 기억한다.
  // 예측: 시작 온도에서 출발해, 지금 온도와 가장 비슷한 기억 3개의 평균 변화량만큼 0.5분씩 굴려 나간다.
  function trainRule(ids) {
    const pairs = [];
    ids.forEach(id => {
      const d = DATASETS[id].data;
      for (let i = 0; i + 2 < d.length; i++) {
        const rate = (d[i + 2].T - d[i].T) / (d[i + 2].t - d[i].t); // ℃/분
        pairs.push({ T: (d[i].T + d[i + 1].T) / 2, rate, from: id });
      }
    });
    return { ids: [...ids], pairs };
  }
  function predictRate(model, T, k = 3) {
    const near = model.pairs.map(p => ({ d: Math.abs(p.T - T), r: p.rate })).sort((a, b) => a.d - b.d).slice(0, k);
    return near.reduce((s, x) => s + x.r, 0) / near.length;
  }
  function rollout(model, T0, tEnd, dt = 0.5) {
    const out = [{ t: 0, T: T0 }]; let T = T0;
    for (let t = dt; t <= tEnd + 1e-9; t += dt) { T += predictRate(model, T) * dt; out.push({ t: +t.toFixed(2), T }); }
    return out;
  }
  function mae(pred, data) {
    let s = 0, n = 0;
    data.forEach(p => { const q = pred.find(x => Math.abs(x.t - p.t) < 1e-6); if (q) { s += Math.abs(q.T - p.T); n++; } });
    return n ? s / n : 0;
  }

  // ---------- 5. 외삽 예측과 상태 판정 ----------
  function stateAt(ds, T) {
    if (T >= ds.bp) return '기체';
    if (T <= ds.mp) return '고체';
    return '액체';
  }
  const PHASE_KO = { L: '액체', S: '고체', LG: '액체+기체(끓는 중)', LS: '액체+고체(어는 중)' };

  function at(data, t) { // 가장 가까운 측정점
    return data.reduce((b, p) => (Math.abs(p.t - t) < Math.abs(b.t - t) ? p : b), data[0]);
  }

  root.PC = { DATASETS, SUBSTANCE, SEG_LABELS, PHASE_KO, linfit, segment, recommendK, trainRule, predictRate, rollout, mae, stateAt, at };
})(typeof window !== 'undefined' ? window : globalThis);
