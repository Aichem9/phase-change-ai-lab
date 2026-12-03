// 수업 코드 입장 · 활동 기록 저장 · AI 피드백 (Vercel API ↔ Supabase)
(function () {
  const App = window.PCApp;
  const LS_T = 'pclab_token', LS_S = 'pclab_who', LS_SCH = 'pclab_school';
  const QUESTIONS = [
    '가열 데이터로만 학습한 AI가 냉동실 실험 결과를 맞히지 못한 까닭을 데이터와 AI 학습의 관점에서 설명해 보자.',
    '물 데이터로 학습한 AI가 에탄올도 0 ℃에서 언다고 예측한 까닭은 무엇이고, 어떻게 바로잡을 수 있을까?',
    '물이 끓거나 어는 동안 온도가 일정한 까닭을 입자 운동과 입자 배열(인력)로 설명해 보자.',
    'AI의 직선 예측이 빗나간 구간에서 출입한 열에너지는 어디에 쓰였을까? 입자모형으로 설명해 보자.',
    '과학 실험 데이터로 AI 예측 모델을 만들 때 주의해야 할 점은 무엇일까?'
  ];
  const DSN = { water_heat: '물 가열', ethanol_heat: '에탄올 가열', water_freeze: '물 냉동실', ethanol_freeze: '에탄올 냉동실' };
  let token = localStorage.getItem(LS_T), who = null;
  try { who = JSON.parse(localStorage.getItem(LS_S) || 'null'); } catch (_) {}

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (t) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const n1 = (v) => (v === null || v === undefined ? '-' : Number(v).toFixed(1));

  async function api(path, body) {
    const res = await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (res.status === 401) { logout(data.error); throw new Error(data.error || '다시 들어와 주세요.'); }
    if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
    return data;
  }

  // ---------- 진입 화면 ----------
  function buildOverlay() {
    const urlCode = (new URLSearchParams(location.search).get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const o = document.createElement('div');
    o.id = 'pl-overlay';
    o.className = 'fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4';
    o.innerHTML = `
      <form id="pl-login" class="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6 space-y-3">
        <div>
          <div class="text-xs font-bold text-orange-700">상태 변화와 열에너지 × AI 예측 실습실</div>
          <h2 class="text-lg font-bold text-slate-900 mt-1">수업에 들어가기</h2>
          <p class="text-xs text-slate-500 mt-1 leading-relaxed">선생님이 알려 준 수업 코드와 내 학교, 학번을 입력한다. 활동 기록과 AI 피드백은 선생님에게 전달된다. 다른 사람의 학번으로 들어가지 않는다.</p>
        </div>
        <label class="block text-[11px] font-bold text-slate-600">수업 코드 (6자리)
          <input id="pl-code" maxlength="6" autocomplete="off" value="${esc(urlCode)}" placeholder="예: K7P2QX" class="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base mono uppercase tracking-[0.3em]"></label>
        <label class="block text-[11px] font-bold text-slate-600">학교
          <input id="pl-school" maxlength="40" autocomplete="off" value="${esc(localStorage.getItem(LS_SCH) || '')}" placeholder="예: 인창중학교" class="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"></label>
        <label class="block text-[11px] font-bold text-slate-600">학번
          <input id="pl-no" inputmode="numeric" maxlength="20" autocomplete="off" placeholder="예: 10105" class="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base mono"></label>
        <p id="pl-err" class="text-xs text-rose-700 min-h-[1rem]"></p>
        <button class="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold">들어가기</button>
      </form>`;
    document.body.appendChild(o);
    $('pl-login').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true; $('pl-err').textContent = '';
      try {
        const d = await api('join', { code: $('pl-code').value, school: $('pl-school').value, no: $('pl-no').value });
        token = d.token; who = { code: d.code, school: d.school, no: d.no, title: d.title };
        localStorage.setItem(LS_T, token); localStorage.setItem(LS_S, JSON.stringify(who)); localStorage.setItem(LS_SCH, d.school);
        o.remove(); onIn();
      } catch (err) { $('pl-err').textContent = err.message; }
      btn.disabled = false;
    });
    setTimeout(() => (urlCode ? (localStorage.getItem(LS_SCH) ? $('pl-no') : $('pl-school')) : $('pl-code'))?.focus(), 50);
  }

  function logout(msg) {
    localStorage.removeItem(LS_T); localStorage.removeItem(LS_S);
    token = null; who = null;
    $('pl-user')?.remove();
    if (!$('pl-overlay')) buildOverlay();
    if (msg) $('pl-err').textContent = msg;
  }

  function onIn() {
    if (!$('pl-user')) {
      const u = document.createElement('div');
      u.id = 'pl-user';
      u.className = 'mt-2 flex flex-wrap items-center gap-2 text-xs';
      u.innerHTML = `<span class="px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-100">${esc(who.title || '')} <span class="mono">${esc(who.code)}</span></span>
        <span class="px-2.5 py-1 rounded-full bg-white/10 border border-white/20">${esc(who.school)} · <span class="mono">${esc(who.no)}</span></span>
        <span id="pl-save" class="text-emerald-300"></span>
        <button id="pl-out" class="ml-auto px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/20">나가기</button>`;
      $('head-box').appendChild(u);
      $('pl-out').onclick = () => logout();
    }
    loadHistory();
  }

  // ---------- 저장 ----------
  App.save = async (activity, data) => {
    if (!token) throw new Error('수업 코드로 들어와야 저장됩니다.');
    await api('event', { token, activity, data });
    const st = $('pl-save');
    if (st) { st.textContent = '💾 활동 기록 저장됨'; setTimeout(() => { st.textContent = ''; }, 3000); }
    loadHistory();
  };
  App.onDone = (n) => App.markDone(n);

  function describe(e) {
    const d = e.data || {};
    if (e.activity === 'act1') return `<b>탐구 1</b> ${DSN[d.ds] || ''} · 내 예측 ${n1(d.pred_T)}℃ / 직선 ${n1(d.lin_T)}℃ / 실제 ${n1(d.actual_T)}℃ · 입자모형 ${d.correct}/${d.total}`;
    if (e.activity === 'act2') return `<b>탐구 2</b> ${d.mission || '자유'} · ${(d.train || []).map(x => DSN[x]).join('+')} → ${DSN[d.target] || ''} · 오차 ${n1(d.mae)}℃${d.choice ? (d.choice_ok ? ' · 원인 ✓' : ' · 원인 ✗') : ''}`;
    if (e.activity === 'act3') return `<b>탐구 3</b> ${DSN[d.ds] || ''} · AI ${n1(d.ai_T)}℃(${esc(d.ai_state)}) / 실제 ${n1(d.actual_T)}℃ · 잠열 구간 ${d.latent_clicked ? '확인' : '미확인'}`;
    return esc(e.activity);
  }

  async function loadHistory() {
    try {
      const h = await api('history', { token });
      const ai = h.ai || {};
      $('fb-send').disabled = !ai.ready;
      $('fb-msg').textContent = !ai.ready
        ? (ai.enabled === false ? '선생님이 AI 피드백을 잠시 꺼 두었습니다.' : '선생님이 AI 피드백을 켜면 사용할 수 있습니다.')
        : `오늘 남은 AI 피드백 ${ai.remaining}번`;
      const ev = h.events || [];
      $('fb-events').innerHTML = ev.map(e => `<div class="px-3 py-1.5"><span class="text-slate-400 mr-1">${fmt(e.created_at)}</span>${describe(e)}</div>`).join('') || '<div class="px-3 py-3 text-slate-400">아직 기록이 없습니다.</div>';
      $('fb-list').innerHTML = (h.reflections || []).map(f => `<details class="border border-slate-200 rounded-xl p-3 text-xs"><summary class="cursor-pointer font-bold text-slate-700">${fmt(f.created_at)} · ${esc(f.question.slice(0, 40))}…</summary><p class="mt-2 text-slate-600 whitespace-pre-line"><b>내 답:</b> ${esc(f.answer)}</p><p class="mt-2 text-indigo-900 whitespace-pre-line"><b>AI 피드백:</b> ${esc(f.ai_feedback)}</p></details>`).join('')
        || '<p class="text-xs text-slate-400">아직 받은 피드백이 없습니다.</p>';
      // 완료 표시 되살리기
      if (ev.some(e => e.activity === 'act1')) App.markDone(1);
      const ms = [...new Set(ev.filter(e => e.activity === 'act2' && e.data?.choice_ok).map(e => e.data.mission))];
      if (ms.length) App.restoreMissions(ms);
      if (['M1', 'M2', 'M3', 'M4'].every(m => ms.includes(m))) App.markDone(2);
      if (ev.some(e => e.activity === 'act3' && e.data?.latent_clicked && e.data?.explanation)) App.markDone(3);
      if ((h.reflections || []).length) App.markDone(4);
    } catch (e) { console.warn(e); }
  }

  // ---------- AI 피드백 ----------
  $('fb-q').innerHTML = QUESTIONS.map((q, i) => `<option value="${i}">${i + 1}. ${esc(q)}</option>`).join('');
  App.gotoFeedback = (qi, text) => { $('fb-q').value = String(qi); if (!$('fb-a').value.trim()) $('fb-a').value = text; else $('fb-a').value += `\n${text}`; $('fb-a').focus(); };
  $('fb-send').onclick = async () => {
    const btn = $('fb-send'), msg = $('fb-msg');
    const q = QUESTIONS[Number($('fb-q').value)], a = $('fb-a').value.trim();
    if (a.length < 10) { msg.textContent = '답을 10자 이상 써 주세요.'; return; }
    btn.disabled = true; msg.textContent = 'AI가 답과 활동 기록을 읽고 있습니다…';
    try {
      const d = await api('feedback', { token, question: q, answer: a });
      $('fb-out').textContent = d.feedback; $('fb-out').classList.remove('hidden');
      App.markDone(4);
      await loadHistory();
      msg.textContent = `저장했습니다. 오늘 남은 AI 피드백 ${d.remaining}번`;
      return;
    } catch (e) { msg.textContent = e.message; }
    btn.disabled = false;
  };

  if (token && who) onIn(); else buildOverlay();
})();
