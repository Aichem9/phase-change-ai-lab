-- 이 파일은 Supabase에 적용한 스키마의 사본이다. public.app_config(server_secret)와 public._check_secret()이 있어야 한다.
-- 처음부터 만드는 경우:
-- create table public.app_config (key text primary key, value text not null);
-- alter table public.app_config enable row level security;
-- insert into public.app_config values ('server_secret', encode(gen_random_bytes(32), 'hex'));
-- create function public._check_secret(p_secret text) returns void language plpgsql security definer set search_path = public as $$
-- begin if p_secret is null or p_secret <> (select value from public.app_config where key = 'server_secret') then raise exception 'forbidden' using errcode = '42501'; end if; end $$;

create table public.pc_classes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  title text not null,
  teacher_school text,
  pw_hash text not null,
  anthropic_key_enc text,
  ai_enabled boolean not null default true,
  ai_model text not null default 'claude-sonnet-5-5',
  feedback_limit int not null default 10,
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.pc_students (
  id bigint generated always as identity primary key,
  class_id uuid not null references public.pc_classes(id) on delete cascade,
  school text not null,
  student_no text not null,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (class_id, school, student_no)
);
create table public.pc_events (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.pc_students(id) on delete cascade,
  activity text not null,
  data jsonb,
  created_at timestamptz not null default now()
);
create table public.pc_reflections (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.pc_students(id) on delete cascade,
  question text not null,
  answer text not null,
  ai_feedback text,
  model text,
  created_at timestamptz not null default now()
);
create index on public.pc_students(class_id);
create index on public.pc_events(student_id, created_at desc);
create index on public.pc_reflections(student_id, created_at desc);
alter table public.pc_classes enable row level security;
alter table public.pc_students enable row level security;
alter table public.pc_events enable row level security;
alter table public.pc_reflections enable row level security;
revoke all on public.pc_classes, public.pc_students, public.pc_events, public.pc_reflections from anon, authenticated;

create or replace function public.pc_api_class_create(p_secret text, p_title text, p_school text, p_pw_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_code text; v_id uuid; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
  perform public._check_secret(p_secret);
  loop
    v_code := '';
    for i in 1..6 loop v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists (select 1 from public.pc_classes where code = v_code);
  end loop;
  insert into public.pc_classes(code, title, teacher_school, pw_hash)
  values (v_code, left(p_title, 60), nullif(left(p_school, 60), ''), p_pw_hash) returning id into v_id;
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

create or replace function public.pc_api_class_get(p_secret text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._check_secret(p_secret);
  return (select to_jsonb(c) from public.pc_classes c where c.code = upper(trim(p_code)));
end $$;

create or replace function public.pc_api_class_get_by_id(p_secret text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._check_secret(p_secret);
  return (select to_jsonb(c) from public.pc_classes c where c.id = p_id);
end $$;

create or replace function public.pc_api_class_update(p_secret text, p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._check_secret(p_secret);
  update public.pc_classes set
    title = coalesce(left(p->>'title', 60), title),
    pw_hash = coalesce(p->>'pw_hash', pw_hash),
    anthropic_key_enc = case when p ? 'anthropic_key_enc' then p->>'anthropic_key_enc' else anthropic_key_enc end,
    ai_enabled = coalesce((p->>'ai_enabled')::boolean, ai_enabled),
    ai_model = coalesce(p->>'ai_model', ai_model),
    feedback_limit = coalesce((p->>'feedback_limit')::int, feedback_limit),
    is_open = coalesce((p->>'is_open')::boolean, is_open)
  where id = p_id;
end $$;

create or replace function public.pc_api_class_delete(p_secret text, p_class_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._check_secret(p_secret);
  delete from public.pc_classes where id = p_class_id;
end $$;

create or replace function public.pc_api_student_join(p_secret text, p_class_id uuid, p_school text, p_no text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform public._check_secret(p_secret);
  insert into public.pc_students(class_id, school, student_no) values (p_class_id, left(p_school, 60), left(p_no, 20))
  on conflict (class_id, school, student_no) do update set last_seen = now()
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.pc_api_student_delete(p_secret text, p_class_id uuid, p_ids bigint[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public._check_secret(p_secret);
  delete from public.pc_students where class_id = p_class_id and id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.pc_api_save_event(p_secret text, p_sid bigint, p_activity text, p_data jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform public._check_secret(p_secret);
  insert into public.pc_events(student_id, activity, data) values (p_sid, left(p_activity, 20), p_data) returning id into v_id;
  update public.pc_students set last_seen = now() where id = p_sid;
  return v_id;
end $$;

create or replace function public.pc_api_save_reflection(p_secret text, p_sid bigint, p_question text, p_answer text, p_feedback text, p_model text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform public._check_secret(p_secret);
  insert into public.pc_reflections(student_id, question, answer, ai_feedback, model)
  values (p_sid, left(p_question, 500), left(p_answer, 3000), p_feedback, p_model) returning id into v_id;
  update public.pc_students set last_seen = now() where id = p_sid;
  return v_id;
end $$;

create or replace function public.pc_api_count_reflections_today(p_secret text, p_sid bigint)
returns int language plpgsql security definer set search_path = public as $$
begin
  perform public._check_secret(p_secret);
  return (select count(*) from public.pc_reflections where student_id = p_sid and created_at > now() - interval '24 hours');
end $$;

create or replace function public.pc_api_my_history(p_secret text, p_sid bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._check_secret(p_secret);
  return jsonb_build_object(
    'events', coalesce((select jsonb_agg(e order by e.created_at desc) from (select id, activity, data, created_at from public.pc_events where student_id = p_sid order by created_at desc limit 80) e), '[]'::jsonb),
    'reflections', coalesce((select jsonb_agg(f order by f.created_at desc) from (select id, question, answer, ai_feedback, created_at from public.pc_reflections where student_id = p_sid order by created_at desc limit 50) f), '[]'::jsonb));
end $$;

create or replace function public.pc_api_teacher_data(p_secret text, p_class_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._check_secret(p_secret);
  return jsonb_build_object(
    'students', coalesce((select jsonb_agg(s order by s.school, s.student_no) from (select id, school, student_no, created_at, last_seen from public.pc_students where class_id = p_class_id) s), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(x order by x.created_at desc) from (select e.*, s.school, s.student_no from public.pc_events e join public.pc_students s on s.id = e.student_id where s.class_id = p_class_id) x), '[]'::jsonb),
    'reflections', coalesce((select jsonb_agg(x order by x.created_at desc) from (select f.*, s.school, s.student_no from public.pc_reflections f join public.pc_students s on s.id = f.student_id where s.class_id = p_class_id) x), '[]'::jsonb));
end $$;
