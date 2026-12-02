-- Supersedes daily-digest.sql for notification delivery. Preserve historical digest records.
begin;
create table if not exists feedback_private.instant_mail (
 feedback_id uuid primary key,
 created_at timestamptz not null default now(),
 request_id bigint,
 state text not null check (state in ('pending','confirmed','failed','ambiguous','disabled')),
 completed_at timestamptz,
 response_status integer
);
alter table feedback_private.instant_mail enable row level security;
revoke all on feedback_private.instant_mail from public,anon,authenticated,service_role;
create or replace function feedback_private.notify_new_feedback()
returns trigger language plpgsql security definer set search_path='' as $$
declare cfg feedback_private.settings%rowtype; req bigint; body jsonb;
begin
 -- Private trigger only: no caller-supplied recipient or endpoint.
 if TG_OP <> 'INSERT' or TG_TABLE_SCHEMA <> 'public' or TG_TABLE_NAME <> 'feedback_inbox' then
   raise exception 'Unexpected trigger context';
 end if;
 if new.status='spam' then return new; end if;
 insert into feedback_private.instant_mail(feedback_id,state) values(new.id,'pending')
 on conflict do nothing;
 if not found then return new; end if;
 begin
  select * into cfg from feedback_private.settings where id=true;
  if not found or not cfg.mail_enabled or cfg.mail_endpoint is null then
   update feedback_private.instant_mail set state='disabled',completed_at=now() where feedback_id=new.id;
   return new;
  end if;
  if cfg.mail_endpoint !~ '^https://formsubmit[.]co/ajax/[A-Za-z0-9@._%+~-]+$'
    or cfg.inbox_url not like 'https://supabase.com/dashboard/project/%' then
   raise exception 'Invalid notification configuration';
  end if;
  body:=jsonb_build_object(
   '_subject','[Melvor 2 Wiki] New suggestion - '||left(regexp_replace(new.page,'[[:cntrl:]]',' ','g'),120),
   '_captcha','false','_template','table','_url','https://melvor2wiki.github.io/',
   'page',new.page,'page_url',new.page_url,'suggestion',new.suggestion,
   'received_at',to_char(new.created_at at time zone 'Europe/Rome','YYYY-MM-DD HH24:MI:SS')||' Europe/Rome',
   'view_all_suggestions',cfg.inbox_url);
  req:=net.http_post(url:=cfg.mail_endpoint,body:=body,
   headers:=jsonb_build_object('Content-Type','application/json','Accept','application/json','Referer','https://melvor2wiki.github.io/'),
   timeout_milliseconds:=30000);
  update feedback_private.instant_mail set request_id=req where feedback_id=new.id;
 exception when others then
  -- A mail queue failure must not discard the accepted suggestion.
  update feedback_private.instant_mail set state='failed',completed_at=now() where feedback_id=new.id;
 end;
 return new;
end $$;
revoke all on function feedback_private.notify_new_feedback() from public,anon,authenticated,service_role;
drop trigger if exists feedback_instant_mail on public.feedback_inbox;
create trigger feedback_instant_mail after insert on public.feedback_inbox
 for each row execute function feedback_private.notify_new_feedback();

create or replace function feedback_private.instant_mail_reconcile()
returns void language plpgsql security invoker set search_path='' as $$
declare attempt record; response record; payload jsonb; next_state text;
begin
 perform pg_catalog.pg_advisory_xact_lock(19371,710);
 for attempt in select * from feedback_private.instant_mail where state='pending' for update loop
  select * into response from net._http_response where id=attempt.request_id limit 1;
  if found then
   payload:=null;
   begin payload:=response.content::jsonb; exception when others then payload:=null; end;
   if response.status_code between 200 and 299 and not coalesce(response.timed_out,false)
     and response.error_msg is null and payload->>'success'='true' then next_state:='confirmed';
   elsif coalesce(response.timed_out,false) or response.error_msg is not null or response.status_code is null
     or response.status_code between 200 and 299 or response.status_code>=500 then next_state:='ambiguous';
   else next_state:='failed'; end if;
   update feedback_private.instant_mail set state=next_state,completed_at=now(),response_status=response.status_code
    where feedback_id=attempt.feedback_id;
  elsif attempt.created_at<now()-interval '10 minutes' then
   delete from net.http_request_queue where id=attempt.request_id;
   update feedback_private.instant_mail set state='ambiguous',completed_at=now() where feedback_id=attempt.feedback_id;
  end if;
 end loop;
end $$;
revoke all on function feedback_private.instant_mail_reconcile() from public,anon,authenticated,service_role;
select cron.unschedule(jobid) from cron.job where jobname='feedback-daily-noon-rome';
select cron.schedule('feedback-instant-mail-reconcile','* * * * *','select feedback_private.instant_mail_reconcile();');
commit;
