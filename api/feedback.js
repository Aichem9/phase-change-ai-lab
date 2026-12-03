import { handler, rpc, readToken, HttpError, getClassById, classAi, callClaude } from './_lib.js';

const DS = { water_heat: '물 가열', ethanol_heat: '에탄올 가열', water_freeze: '물 냉동실 냉각', ethanol_freeze: '에탄올 냉동실 냉각' };
const n1 = (v) => (v === null || v === undefined || v === '' ? '-' : Number(v).toFixed(1));

function describe(e) {
  const d = e.data || {};
  if (e.activity === 'act1') return `탐구1 변화점 탐지(${DS[d.ds] || d.ds}): 학생 예측 13분 ${n1(d.pred_T)}℃(${d.pred_state || '-'}), 직선 회귀 ${n1(d.lin_T)}℃, 실측 ${n1(d.actual_T)}℃; 구간 ${d.K}개(AI 추천 ${d.rec_K}개), 입자모형 연결 ${d.correct ?? '-'}/${d.total ?? '-'} 정답`;
  if (e.activity === 'act2') return `탐구2 학습 데이터 바꾸기(${d.mission || '자유'}): [${(d.train || []).map(x => DS[x] || x).join('+')}]로 학습 → ${DS[d.target] || d.target} 예측, 평균 오차 ${n1(d.mae)}℃${d.choice ? `, 원인 고르기: ${d.choice_ok ? '맞음' : '틀림'}` : ''}`;
  if (e.activity === 'act3') return `탐구3 외삽 vs 입자모형(${DS[d.ds] || d.ds}): AI 직선 외삽 13분 ${n1(d.ai_T)}℃(${d.ai_state || '-'}), 실측 ${n1(d.actual_T)}℃(${d.actual_phase || '-'}); 클릭한 시각 ${(d.clicks || []).join(', ') || '없음'}분, 잠열 구간 확인 ${d.latent_clicked ? '함' : '안 함'}${d.explanation ? `; 설명: ${String(d.explanation).slice(0, 300)}` : ''}`;
  return '';
}

const SYSTEM = `너는 중학교 1학년 과학 '물질의 상태 변화와 열에너지 출입' 단원에서 AI 예측 실습을 돕는 과학 선생님이다.
실습실 구성:
- 데이터: 물·에탄올을 가열(열 흡수)한 온도 변화와, 냉동실(-18℃)에 넣어 냉각(열 방출)한 온도 변화. 물은 100℃에서 끓고 0℃에서 언다(냉동실 실험에서 -3℃까지 과냉각 후 0℃로 올라 일정). 에탄올은 78℃에서 끓고 -114℃에서 얼므로 냉동실에서는 얼지 않고 -18℃ 가까이까지 내려간다.
- 탐구1: 처음 3분 데이터만 보고 13분 온도를 예측 → 단순 직선(선형 회귀)과 비교 → 변화점 탐지(구간별 회귀)로 기울기가 0이 되는 구간을 찾아 입자모형과 연결.
- 탐구2: '지금 온도 → 1분 동안 온도 변화' 규칙을 배우는 AI(k-최근접 이웃)를 한 데이터로 학습시켜 다른 데이터에 적용. 가열만 배운 AI는 냉동실에서도 온도가 오른다고 예측하고, 물 냉동실로 배운 AI는 에탄올도 0℃에서 멈춘다(언다)고 오판한다. 각 물질의 데이터로 다시 학습하면 오차가 크게 준다.
- 탐구3: 처음 3분으로 그은 직선을 10분 뒤까지 늘린 외삽 예측이 상태 변화 구간(잠열 구간)에서 빗나가는 까닭을 입자모형으로 설명. 온도가 일정한 동안 출입한 열에너지는 입자 운동(운동 에너지)이 아니라 입자 배열(입자 사이 인력)을 바꾸는 데 쓰인다.

학생의 질문·답과 실제 활동 기록을 읽고 피드백을 써라.
형식: 한국어, 중학교 1학년이 이해할 쉬운 말, 존댓말(~요/~습니다), 4~6문장.
1) 답에서 과학적으로 옳은 점을 구체적으로 칭찬한다.
2) 빠졌거나 틀린 개념은 정답을 통째로 알려 주지 말고 생각을 이끄는 힌트로 바로잡는다. 특히 '열에너지'와 '온도'를 헷갈리거나, 상태 변화 중 열 출입이 없다고 생각하면 짚어 준다.
3) 학생의 활동 기록(예측값, 오차, 입자모형 정답 수 등)을 근거로 하나 이상 언급한다. 기록이 없으면 해당 탐구를 직접 해 보라고 권한다.
4) 마지막 문장은 다음에 생각해 볼 질문 하나로 끝낸다.
답이 질문과 관계없거나 부적절하면 정중하게 질문으로 돌아오도록 안내한다. 마크다운 기호는 쓰지 않는다.`;

export default handler(async (body) => {
  const t = readToken(body.token, 's');
  const sid = t.sid;
  const question = String(body.question ?? '').trim().slice(0, 500);
  const answer = String(body.answer ?? '').trim().slice(0, 3000);
  if (!question) throw new HttpError(400, '질문을 골라 주세요.');
  if (answer.length < 10) throw new HttpError(400, '답을 조금 더 자세히(10자 이상) 써 주세요.');

  const ai = classAi(await getClassById(t.cid));
  if (!ai.enabled) throw new HttpError(403, '선생님이 AI 피드백을 잠시 꺼 두었습니다.');
  if (!ai.apiKey) throw new HttpError(503, '아직 AI 피드백이 준비되지 않았습니다. 선생님께 알려 주세요.');
  const used = await rpc('pc_api_count_reflections_today', { p_sid: sid });
  if (used >= ai.limit) throw new HttpError(429, `AI 피드백은 하루 ${ai.limit}번까지 받을 수 있습니다.`);

  const hist = await rpc('pc_api_my_history', { p_sid: sid });
  const log = (hist?.events || []).slice(0, 12).map(e => `- ${describe(e)}`).join('\n') || '(아직 활동 기록이 없음)';

  const feedback = await callClaude({
    apiKey: ai.apiKey, model: ai.model, system: SYSTEM,
    user: `[탐구 질문]\n${question}\n\n[학생의 답]\n${answer}\n\n[학생의 최근 활동 기록]\n${log}`
  });
  const id = await rpc('pc_api_save_reflection', { p_sid: sid, p_question: question, p_answer: answer, p_feedback: feedback, p_model: ai.model });
  return { id, feedback, remaining: Math.max(0, ai.limit - used - 1) };
});
