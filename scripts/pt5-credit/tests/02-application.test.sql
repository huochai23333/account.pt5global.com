do $$
declare id1 uuid:=gen_random_uuid(); p text:=pg_temp.ref('a',6)||'/'||id1||'/';
  files jsonb:=jsonb_build_object('identity',p||'identity.pdf','address',p||'address.pdf','signature',p||'signature.png');
  lines jsonb:='["starter","stock","earned"]';
  details jsonb:=jsonb_build_object('full_name','Test Applicant','id_number','PRIVATE-ID','birth_date','1995-01-01',
    'address','PRIVATE-ADDRESS','email','applicant@example.invalid','phone','5550000','relationship','owner',
    'ownership','100','customer_name','Test Company','business_address','Test office','proof_date',credit_private.today()::text);
  application jsonb:=jsonb_build_object('id',id1,'lines',lines,'details',details,'files',files,
    'accept_terms',true,'accept_guarantee',true,'version','1.0','agreement',pg_temp.agreement());
  approval jsonb:=jsonb_build_object('id',id1,'approved',lines,'store','Store 1','reason','internal review');
begin
  perform pg_temp.act(7,'apply',application,'credit_starter',7);
  perform pg_temp.act(4,'apply',application,'credit_forbidden');
  perform pg_temp.act(6,'apply',application||'{"agreement":"fake"}','credit_consent');
  perform pg_temp.act(6,'apply',application||'{"accept_guarantee":false}','credit_consent');
  perform pg_temp.act(6,'apply',application,'credit_evidence');
  assert not exists(select from credit_private.applications);
  perform pg_temp.jwt(7);
  set local role authenticated;
  begin
    insert into storage.objects(bucket_id,name,metadata) values('credit-evidence',p||'identity.pdf','{}');
    assert false,'foreign upload allowed';
  exception when insufficient_privilege then null; end;
  reset role;
  perform pg_temp.jwt(6);
  set local role authenticated;
  insert into storage.objects(bucket_id,name,metadata)
  select 'credit-evidence',value,jsonb_build_object('size',1024,'mimetype',
    case key when 'signature' then 'image/png' else 'application/pdf' end) from jsonb_each_text(files);
  reset role;
  perform pg_temp.act(6,'apply',jsonb_set(application,'{files,identity}',to_jsonb(p||'address.pdf')),'credit_evidence');
  perform pg_temp.act(6,'apply',jsonb_set(application,'{details,relationship}','"employee"'),'credit_evidence');
  perform pg_temp.act(6,'apply',jsonb_set(application,'{details,birth_date}',to_jsonb(credit_private.today()::text)),'credit_evidence');
  perform pg_temp.act(6,'apply',jsonb_set(application,'{details,proof_date}',to_jsonb((credit_private.today()-100)::text)),'credit_evidence');
  perform pg_temp.act(6,'apply',application);
  perform pg_temp.act(6,'apply',application,'credit_conflict');
  assert (select count(*)=1 from credit_private.applications where status='pending');
  assert (select count(*)=1 from credit_private.evidence e where e.details->>'id_number'='PRIVATE-ID'
    and agreement=pg_temp.agreement() and accept_terms and accept_guarantee);
  assert position('PRIVATE-ID' in pg_temp.snap(2)::text)=0;
  assert not exists(select from credit_private.receipts r where to_jsonb(r)::text like '%PRIVATE-ID%');
  perform pg_temp.act(4,'review_application',approval,'credit_forbidden');
  perform pg_temp.act(3,'review_application',approval,'credit_forbidden');
  perform pg_temp.act(2,'review_application',approval-'store','credit_starter');
end $$;

savepoint original_applicant;
do $$
declare old_id uuid:=(select id from credit_private.applications where status='pending');
  decline jsonb:=jsonb_build_object('id',old_id,'approved','[]'::jsonb,'reason','login changed');
  new_id uuid:=gen_random_uuid(); folder text:=pg_temp.ref('a',10)||'/'||new_id||'/';
  uploads jsonb:=jsonb_build_object('identity',folder||'identity.png','address',folder||'address.png',
    'signature',folder||'signature.png');
  fresh jsonb:=jsonb_build_object('id',new_id,'lines',jsonb_build_array('earned'),'files',uploads,
    'accept_terms',true,'accept_guarantee',true,'version','1.0','agreement',pg_temp.agreement(),
    'details',jsonb_build_object('full_name','New owner','id_number','NEW-MOCK','birth_date','1990-02-02',
      'address','New address','email','new@example.invalid','phone','5551111','relationship','owner',
      'ownership','100','customer_name','New company','business_address','Office','proof_date',credit_private.today()::text));
begin
  perform pg_temp.rebind(10);
  perform pg_temp.act(2,'review_application',decline||'{"approved":["earned"]}','credit_conflict');
  perform pg_temp.act(1,'review_application',decline-'approved','credit_conflict');
  perform pg_temp.act(3,'review_application',decline,'credit_forbidden');
  perform pg_temp.act(4,'review_application',decline,'credit_forbidden');
  perform pg_temp.act(10,'review_application',decline,'credit_forbidden');
  perform pg_temp.act(10,'apply',fresh,'credit_conflict');
  perform pg_temp.act(2,'review_application',decline);
  assert (select status='rejected' and reviewed_by=pg_temp.ref('a',2) and cardinality(approved)=0
    from credit_private.applications where id=old_id);
  assert pg_temp.snap(10) @> '{"lines":[],"applications":[],"available":{"starter":0,"earned":0}}';
  perform pg_temp.act(5,'review_application',decline,'credit_conflict');
  perform pg_temp.jwt(10);
  set local role authenticated;
  insert into storage.objects(bucket_id,name,metadata)
    select 'credit-evidence',value,'{"size":1024,"mimetype":"image/png"}' from jsonb_each_text(uploads);
  reset role;
  perform pg_temp.act(10,'apply',fresh);
  assert (select applicant=pg_temp.ref('a',10) and status='pending'
    from credit_private.applications where id=new_id);
  assert jsonb_array_length(pg_temp.snap(10)->'applications')=1;
end $$;
\echo PASS stale application cannot grant credit, authorized rejection permits a new owner application
rollback to original_applicant;

do $$
declare id1 uuid:=(select id from credit_private.applications where status='pending');
  p text:=pg_temp.ref('a',6)||'/'||id1||'/';
  approval jsonb:=jsonb_build_object('id',id1,'approved',jsonb_build_array('starter','stock','earned'),
    'store','Store 1','reason','internal review');
  result jsonb; n int; actor int;
begin
  perform pg_temp.act(2,'review_application',approval);
  perform pg_temp.act(5,'review_application',approval,'credit_conflict');
  assert (select reviewed_by=pg_temp.ref('a',2) and status='approved' from credit_private.applications where id=id1);
  assert pg_temp.snap(6) @> '{"available":{"starter":200,"earned":250}}';
  assert position('internal review' in pg_temp.snap(6)::text)=0;
  assert pg_temp.snap(4)->'applications'='[]';
  foreach actor in array array[4,7,8,9,2,3,1,5] loop
    perform pg_temp.jwt(actor);
    set local role authenticated;
    assert not exists(select from storage.objects where bucket_id='credit-evidence'),'download without audit';
    if actor in (4,7,8,9) then
      begin
        perform public.credit_documents(id1,'download');
        assert false,'document read should fail';
      exception when raise_exception then assert sqlerrm='credit_forbidden'; end;
    else
      result:=public.credit_documents(id1,'download');
      assert result#>>'{details,id_number}'='PRIVATE-ID';
      select count(*) into n from storage.objects where bucket_id='credit-evidence';
      assert n=3,'insufficient evidence access';
    end if;
    reset role;
  end loop;
  assert (select count(*)=4 from credit_private.access_events where application_id=id1 and event='download');
  perform pg_temp.jwt(6);
  assert not credit_private.file_access(p||'signature.png','delete');
  assert not credit_private.file_access(p||'signature.png','upload');
  set local role authenticated;
  perform public.credit_documents(id1,'view');
  assert (select count(*)=3 from storage.objects where bucket_id='credit-evidence');
  reset role;
  -- A freshly audited read stops working immediately if the customer changes login.
  perform pg_temp.rebind(10);
  perform pg_temp.snap(6,6,'credit_forbidden');
  assert pg_temp.snap(10)->'applications'='[]';
  foreach actor in array array[6,10] loop
    perform pg_temp.jwt(actor);
    set local role authenticated;
    assert not exists(select from storage.objects where bucket_id='credit-evidence');
    begin
      perform public.credit_documents(id1,'view');
      assert false,'old evidence should not survive ownership change';
    exception when raise_exception then assert sqlerrm='credit_forbidden'; end;
    reset role;
  end loop;
end $$;
\echo PASS signed agreement, role-scoped approval, audited private documents, tamper checks, ownership change
