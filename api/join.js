import { handler, rpc, makeToken, clean, HttpError } from './_lib.js';

export default handler(async (body) => {
  const code = clean(body.code, 10).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const school = clean(body.school, 40);
  const no = clean(body.no, 20).replace(/\s/g, '');
  if (code.length !== 6) throw new HttpError(400, '수업 코드 6자리를 입력해 주세요.');
  if (school.length < 2) throw new HttpError(400, '학교 이름을 입력해 주세요.');
  if (!/^[0-9A-Za-z-]{1,20}$/.test(no)) throw new HttpError(400, '학번을 숫자로 입력해 주세요.');
  const c = await rpc('pc_api_class_get', { p_code: code });
  if (!c) throw new HttpError(404, '없는 수업 코드입니다. 선생님께 다시 확인해 주세요.');
  if (!c.is_open) throw new HttpError(403, '선생님이 이 수업의 입장을 닫아 두었습니다.');
  const sid = await rpc('pc_api_student_join', { p_class_id: c.id, p_school: school, p_no: no });
  return { token: makeToken({ r: 's', cid: c.id, sid, code, school, no }), code, school, no, title: c.title };
});
