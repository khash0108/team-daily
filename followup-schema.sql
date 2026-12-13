-- Task follow-up (Ажлын лист) — adds 2 tables to the existing Team Daily database.
-- In Supabase: SQL Editor > New query, paste this whole file, click Run.
-- Safe to run more than once: it does NOT delete or reset anything.

create table if not exists public.followup_tasks (
  id bigint generated always as identity primary key,
  sort_no integer not null default 0,
  title text not null check (length(trim(title)) > 0),
  owners text not null default '',
  start_date date,
  due_date date,
  status text not null default 'ongoing' check (status in ('not_started', 'ongoing', 'blocked', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.followup_notes (
  id bigint generated always as identity primary key,
  task_id bigint not null references public.followup_tasks(id) on delete cascade,
  author text not null default '',
  content text not null check (length(trim(content)) > 0),
  created_at timestamptz not null default now()
);
create index if not exists followup_notes_task_idx on public.followup_notes (task_id);

create or replace function public.touch_followup() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists touch_followup on public.followup_tasks;
create trigger touch_followup before update on public.followup_tasks
  for each row execute function public.touch_followup();

-- access: anyone with the link (same as the rest of Team Daily)
do $$
declare t text;
begin
  foreach t in array array['followup_tasks', 'followup_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "team access" on public.%I', t);
    execute format('create policy "team access" on public.%I for all to anon, authenticated using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
grant usage, select on all sequences in schema public to anon, authenticated;

-- starting rows from the Excel sheet (only added when the table is empty)
do $$
declare t1 bigint; t2 bigint;
begin
  if exists (select 1 from public.followup_tasks) then return; end if;

  insert into public.followup_tasks (sort_no, title, owners, start_date, due_date, status) values
  (1, 'Шинээр нэмэгдсэн PG3-уудад Time dependent Delivery schedule өөрчлөлтийг RELEX систем руу орон нутгийн дэлгүүрүүдэд оруулж дууссан бөгөөд нэмэлтээр Улаанбаатрын дэлгүүрүүдэд оруулах ажил хийх', 'Энхтамир, Мөнхжин', '2026-12-07', '2026-12-07', 'done')
  returning id into t1;
  insert into public.followup_tasks (sort_no, title, owners, start_date, due_date, status) values
  (2, 'RELEX талаас санал болгосон LSWF, Demand satisfied level, Sensitivity model өөрчлөлтүүдийг 1-14 хоногтоо Fresh категоруудад Prod env-д хийж дууссан бөгөөд үр нөлөөг 12/11 өдрийн RELEX уулзалтаас өмнө шалгана.', 'Уламбаяр, Мөнхжин', '2026-12-07', '2026-12-18', 'ongoing')
  returning id into t2;
  insert into public.followup_tasks (sort_no, title, owners, start_date, due_date, status) values
  (3, 'Урамшууллын мэдээллийг 14 хоногийн өмнө оруулах тохиргоог RELEX талаас UAT test env-рүү 12/4-ны өдөр оруулсан бөгөөд үүнийг тест хийх зорилгоор 2 промо үүсгэж шалгаад ажиллаж буй тохиолдолд Prod руу оруулах шийдвэрийг wk51-д гаргана.', 'Мөнхжин', '2026-12-14', '2026-12-14', 'ongoing'),
  (4, 'Шинээр үүссэн must бүтээгдэхүүний тооцооллыг RELEX систем дэх нөлөөг шалгах. Хариу мэйл илгээх', 'Энхриймаа', '2026-12-09', '2026-12-11', 'ongoing'),
  (5, 'Inventory turnover rate тооцоолол RELEX талд шалгах', 'Энхриймаа', '2026-12-09', '2026-12-11', 'ongoing'),
  (6, 'Import production тооцоолол RELEX сайжруулах', 'Энхриймаа, Мөнхжин', '2026-12-09', '2026-12-11', 'ongoing'),
  (7, 'Өнөөдрийн танилцуулсан TEST & Prod орчны PPT-ээ Aengus-ийн шэйрд оруулах', 'Уламбаяр', '2026-12-11', '2026-12-11', 'ongoing'),
  (8, 'Өөрийн тооцооллын OTIF болон Уламбаяр OTIF тооцоолол зөрүүг шалгах зайрмагны OTIF ялгаатай байсан эсэх', 'Энхриймаа', '2026-12-14', '2026-12-14', 'ongoing'),
  (9, 'New batch size бүтээгдэхүүн follow up хийх', 'Энхриймаа', '2026-12-14', '2026-12-14', 'ongoing'),
  (10, 'Агуулахын захиалгатай холбоотой асуудлуудыг шалгах', 'Мөнхжин, Хашбат', '2026-12-14', '2026-12-14', 'ongoing'),
  (11, 'Газрын BI тайланг нэгтэх', 'Уламбаяр', '2026-12-14', '2026-12-14', 'ongoing'),
  (12, 'wk50 Weekly report, RELEX operation report гаргах', 'Хашбат', '2026-12-14', '2026-12-14', 'ongoing'),
  (13, 'Импортын BI тооцоолол OTW шалгах, COLD суваг нэмэх', 'Хашбат', '2026-12-14', '2026-12-14', 'ongoing'),
  (14, 'RELEX группүүдийн асуултад хариулах', 'Бүгд', '2026-12-14', '2026-12-14', 'ongoing'),
  (15, 'BSD file уншиж дуусгах', 'Энхриймаа, Уламбаяр', '2026-12-14', '2026-12-14', 'ongoing'),
  (16, 'Task schedule файл сайжруулах', 'Хашбат', '2026-12-14', '2026-12-14', 'ongoing');

  insert into public.followup_notes (task_id, author, content) values
  (t1, '', 'Хийгдэж дууссан'),
  (t2, '', '12/13: jjjj, 12/14');
end $$;

-- make the new tables visible to the website immediately
notify pgrst, 'reload schema';
