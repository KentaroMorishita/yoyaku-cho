-- 予約帖の台帳。visit_date は YYYY-MM-DD、start_minute は 0 時からの分。
create table if not exists schema_migrations (
  version integer primary key,
  applied_at text not null
);

create table if not exists reservations (
  id integer primary key autoincrement,
  guest_name text not null,
  phone text not null,
  party_size integer not null,
  visit_date text not null,
  start_minute integer not null,
  duration_minute integer not null,
  note text not null,
  status text not null,
  created_at text not null
);

create index if not exists reservations_visit_date
  on reservations (visit_date, start_minute);
