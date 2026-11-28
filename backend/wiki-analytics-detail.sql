create table wiki_analytics.page_daily (
  day date not null, page text not null, pageviews bigint not null,
  primary key(day,page)
);
create table wiki_analytics.visitor (
  id bytea primary key, first_seen timestamptz not null, last_seen timestamptz not null
);
create table wiki_analytics.session (
  id bytea primary key, visitor_id bytea not null, started_at timestamptz not null,
  last_seen timestamptz not null, returning_visitor boolean not null, country text not null,
  device text not null, browser text not null, source text not null,
  active_seconds integer not null default 0,
  unique(visitor_id, id)
);
create index wiki_session_day on wiki_analytics.session(started_at);
create index wiki_session_last_seen on wiki_analytics.session(last_seen);
create index wiki_visitor_last_seen on wiki_analytics.visitor(last_seen);
alter table wiki_analytics.page_daily enable row level security;
alter table wiki_analytics.visitor enable row level security;
alter table wiki_analytics.session enable row level security;
revoke all on wiki_analytics.page_daily, wiki_analytics.visitor, wiki_analytics.session from public, anon, authenticated;

create function wiki_analytics.record_traffic(
  section_name text, page_key text, new_visit boolean, visitor_token uuid, session_token uuid,
  active_time integer, device_kind text, browser_kind text, traffic_source text
) returns void language plpgsql security definer set search_path='' as $$
declare
  headers jsonb := coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
  stamp timestamptz := statement_timestamp();
  rome_day date := (stamp at time zone 'Europe/Rome')::date;
  visitor_hash bytea;
  session_hash bytea;
  first_touch timestamptz;
  country_code text;
begin
  if headers->>'origin' is distinct from 'https://melvor2wiki.github.io' then return; end if;
  if section_name is not null then
    if section_name not in ('home','entry','category','search','family','experience','idle','money','pets','guides','guide','feedback','completion','save','combat','patch')
       or length(coalesce(page_key,'')) not between 1 and 120
       or page_key !~ '^(/|[a-z]+(/[A-Za-z0-9_:/.-]+)?)$'
       or split_part(page_key,'/',1) is distinct from (case when section_name='home' then '' else section_name end)
    then return; end if;
    insert into wiki_analytics.daily_traffic as t values(rome_day,section_name,1,case when new_visit then 1 else 0 end)
      on conflict (day,section) do update set pageviews=t.pageviews+1,visits=t.visits+excluded.visits;
    insert into wiki_analytics.page_daily as p values(rome_day,page_key,1)
      on conflict(day,page) do update set pageviews=p.pageviews+1;
  end if;
  if visitor_token is null or session_token is null then return; end if;
  visitor_hash := sha256(convert_to(visitor_token::text,'UTF8'));
  session_hash := sha256(convert_to(session_token::text,'UTF8'));
  if exists(select 1 from wiki_analytics.session s where s.id=session_hash and s.visitor_id=visitor_hash) then
    update wiki_analytics.session s
      set active_seconds=greatest(s.active_seconds,least(greatest(coalesce(active_time,0),0),
          greatest(0,extract(epoch from stamp-s.started_at)::integer+5),43200)),
          last_seen=stamp
      where s.id=session_hash and s.visitor_id=visitor_hash and stamp-s.last_seen between interval '0' and interval '35 minutes';
    return;
  end if;
  if section_name is null and traffic_source is null then return; end if;
  insert into wiki_analytics.visitor as v values(visitor_hash,stamp,stamp)
    on conflict(id) do update set last_seen=excluded.last_seen returning first_seen into first_touch;
  country_code := upper(coalesce(headers->>'cf-ipcountry',''));
  if country_code !~ '^[A-Z]{2}$' or country_code in ('XX','ZZ','T1') then country_code := 'Unknown'; end if;
  insert into wiki_analytics.session(id,visitor_id,started_at,last_seen,returning_visitor,country,device,browser,source)
  values(session_hash,visitor_hash,stamp,stamp,first_touch<stamp,country_code,
    case when device_kind in ('Desktop','Mobile','Tablet') then device_kind else 'Unknown' end,
    case when browser_kind in ('Chrome','Safari','Firefox','Edge','Samsung Internet','Opera','Other') then browser_kind else 'Other' end,
    case when traffic_source in ('Google','Bing','DuckDuckGo','Other search','Reddit','Discord','Steam','YouTube','X','Facebook','GitHub','Other sites','Direct / unknown') then traffic_source else 'Direct / unknown' end)
  on conflict(id) do nothing;
end;
$$;
revoke all on function wiki_analytics.record_traffic(text,text,boolean,uuid,uuid,integer,text,text,text) from public,anon,authenticated;
grant execute on function wiki_analytics.record_traffic(text,text,boolean,uuid,uuid,integer,text,text,text) to anon;

create function public.record_wiki_traffic(
  section_name text, page_key text, new_visit boolean,
  visitor_token uuid default null, session_token uuid default null, active_time integer default 0,
  device_kind text default null, browser_kind text default null, traffic_source text default null
) returns void language sql security invoker set search_path='' as $$
select wiki_analytics.record_traffic(section_name,page_key,new_visit,visitor_token,session_token,active_time,device_kind,browser_kind,traffic_source);
$$;
revoke all on function public.record_wiki_traffic(text,text,boolean,uuid,uuid,integer,text,text,text) from public,anon,authenticated;
grant execute on function public.record_wiki_traffic(text,text,boolean,uuid,uuid,integer,text,text,text) to anon;

select cron.schedule('wiki-analytics-retention','17 3 * * *',$clean$
  delete from wiki_analytics.session where last_seen < now()-interval '90 days';
  delete from wiki_analytics.visitor where last_seen < now()-interval '90 days';
$clean$);
