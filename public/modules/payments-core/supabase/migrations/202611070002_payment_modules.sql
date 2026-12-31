-- Payment Core records only. No provider is connected by this migration.
create table public.merchant_payment_records(
 id uuid primary key default gen_random_uuid(),delivery_id uuid not null references public.delivery_orders(id) on delete restrict,
 provider text not null check(provider in('linepay','applepay','taiwanpay','jkopay','wechatpay','cash','manual')),
 amount_minor bigint not null check(amount_minor>0),currency text not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in('manual_unverified','provider_verified','voided')),
 provider_reference text,recorded_by uuid not null references auth.users(id),idempotency_key text not null,
 created_at timestamptz not null default now(),unique(recorded_by,idempotency_key)
);
create table public.courier_settlement_requests(
 id uuid primary key default gen_random_uuid(),delivery_id uuid not null references public.delivery_orders(id) on delete restrict,
 courier_user_id uuid not null references auth.users(id),kind text not null check(kind in('cash_handover','settlement')),
 amount_minor bigint not null check(amount_minor>0),currency text not null check(currency ~ '^[A-Z]{3}$'),
 reason text not null check(char_length(reason) between 1 and 1000),status text not null default 'pending' check(status in('pending','approved','denied','canceled')),
 idempotency_key text not null,reviewer_id uuid references auth.users(id),review_note text,created_at timestamptz not null default now(),reviewed_at timestamptz,
 unique(courier_user_id,idempotency_key)
);
create table public.payment_audit_events(id bigint generated always as identity primary key,entity_type text not null,entity_id uuid not null,actor_id uuid references auth.users(id),old_status text,new_status text not null,note text,created_at timestamptz not null default now());
alter table public.merchant_payment_records enable row level security;alter table public.courier_settlement_requests enable row level security;alter table public.payment_audit_events enable row level security;
create policy merchant_payment_read on public.merchant_payment_records for select to authenticated using(private.has_role('merchant'));
create policy courier_settlement_read on public.courier_settlement_requests for select to authenticated using((courier_user_id=auth.uid() and private.has_role('courier')) or private.has_role('merchant'));
create policy payment_audit_merchant_read on public.payment_audit_events for select to authenticated using(private.has_role('merchant'));

create or replace function public.record_manual_payment(p_delivery_id uuid,p_provider text,p_amount_minor bigint,p_currency text,p_idempotency_key text) returns uuid language plpgsql security definer set search_path=public as $$
declare result uuid;order_amount bigint;order_currency text;recorded bigint;existing merchant_payment_records%rowtype; begin
 if not private.has_role('merchant') then raise exception 'forbidden';end if;
 select amount_minor,currency into order_amount,order_currency from delivery_orders where id=p_delivery_id for update;
 if p_provider not in('cash','manual') or order_amount is null or p_amount_minor<=0 or p_amount_minor>order_amount or upper(p_currency)<>order_currency then raise exception 'invalid manual payment';end if;
 select * into existing from merchant_payment_records where recorded_by=auth.uid() and idempotency_key=p_idempotency_key;
 if existing.id is not null then if existing.delivery_id=p_delivery_id and existing.provider=p_provider and existing.amount_minor=p_amount_minor and existing.currency=order_currency then return existing.id;end if;raise exception 'idempotency conflict';end if;
 select coalesce(sum(amount_minor),0) into recorded from merchant_payment_records where delivery_id=p_delivery_id and status in('manual_unverified','provider_verified');if recorded+p_amount_minor>order_amount then raise exception 'recorded amount exceeds verified order amount';end if;
 insert into merchant_payment_records(delivery_id,provider,amount_minor,currency,status,recorded_by,idempotency_key) values(p_delivery_id,p_provider,p_amount_minor,order_currency,'manual_unverified',auth.uid(),p_idempotency_key) returning id into result;
 insert into payment_audit_events(entity_type,entity_id,actor_id,new_status,note) values('merchant_payment',result,auth.uid(),'manual_unverified','人工登錄，尚未支付商驗證');return result;
end $$;
create or replace function public.create_courier_settlement(p_delivery_id uuid,p_kind text,p_amount_minor bigint,p_currency text,p_reason text,p_idempotency_key text) returns uuid language plpgsql security definer set search_path=public as $$
declare result uuid;order_amount bigint;order_currency text;reserved bigint;existing courier_settlement_requests%rowtype;begin
 if not private.has_role('courier') then raise exception 'forbidden';end if;
 select amount_minor,currency into order_amount,order_currency from delivery_orders where id=p_delivery_id and courier_user_id=auth.uid() and status='delivered' for update;
 if order_amount is null or p_kind not in('cash_handover','settlement') or p_amount_minor<=0 or upper(p_currency)<>order_currency or char_length(trim(p_reason)) not between 1 and 1000 then raise exception 'invalid settlement';end if;
 select * into existing from courier_settlement_requests where courier_user_id=auth.uid() and idempotency_key=p_idempotency_key;if existing.id is not null then if existing.delivery_id=p_delivery_id and existing.kind=p_kind and existing.amount_minor=p_amount_minor and existing.currency=order_currency and existing.reason=trim(p_reason) then return existing.id;end if;raise exception 'idempotency conflict';end if;
 select coalesce(sum(amount_minor),0) into reserved from courier_settlement_requests where delivery_id=p_delivery_id and kind=p_kind and status in('pending','approved');if reserved+p_amount_minor>order_amount then raise exception 'settlement exceeds order amount';end if;
 insert into courier_settlement_requests(delivery_id,courier_user_id,kind,amount_minor,currency,reason,idempotency_key) values(p_delivery_id,auth.uid(),p_kind,p_amount_minor,order_currency,trim(p_reason),p_idempotency_key) returning id into result;
 insert into payment_audit_events(entity_type,entity_id,actor_id,new_status,note) values('courier_settlement',result,auth.uid(),'pending','申請建立，尚未付款或結算');return result;
end $$;
create or replace function public.review_courier_settlement(p_request_id uuid,p_decision text,p_note text default null) returns void language plpgsql security definer set search_path=public as $$
declare old text;begin if not private.has_role('merchant') or p_decision not in('approved','denied') then raise exception 'forbidden';end if;select status into old from courier_settlement_requests where id=p_request_id for update;if old is distinct from 'pending' then raise exception 'request missing or already reviewed';end if;update courier_settlement_requests set status=p_decision,reviewer_id=auth.uid(),review_note=left(p_note,1000),reviewed_at=now() where id=p_request_id;insert into payment_audit_events(entity_type,entity_id,actor_id,old_status,new_status,note) values('courier_settlement',p_request_id,auth.uid(),old,p_decision,left(p_note,1000));end $$;
revoke all on function public.record_manual_payment(uuid,text,bigint,text,text),public.create_courier_settlement(uuid,text,bigint,text,text,text),public.review_courier_settlement(uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_manual_payment(uuid,text,bigint,text,text),public.create_courier_settlement(uuid,text,bigint,text,text,text),public.review_courier_settlement(uuid,text,text) to authenticated;
grant select on public.merchant_payment_records,public.courier_settlement_requests,public.payment_audit_events to authenticated;
