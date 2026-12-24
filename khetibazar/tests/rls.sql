\set ON_ERROR_STOP 1
insert into auth.users values('00000000-0000-0000-0000-00000000000f','f@x','{"full_name":"Farmer","role":"farmer"}'),('00000000-0000-0000-0000-00000000000b','b@x','{"full_name":"Buyer","role":"admin"}');
do $$begin assert (select role from profiles where full_name='Buyer')='buyer','signup escalation'; end$$;
set role authenticated; set test.uid='00000000-0000-0000-0000-00000000000f';
insert into product_listings(farmer_id,crop_id,quantity,unit,district,contact_phone) select auth.uid(),id,10,'kg','Morang','9800000000' from crops limit 1;
do $$begin begin update profiles set role='admin'; raise exception 'FAIL role change'; exception when insufficient_privilege then null; end; end$$;
set test.uid='00000000-0000-0000-0000-00000000000b';
insert into enquiries(listing_id,buyer_id,farmer_id,buyer_name,contact,required_quantity) select id,auth.uid(),auth.uid(),'B','98',5 from product_listings;
do $$declare n int; begin update product_listings set quantity=1; get diagnostics n=row_count; assert n=0,'buyer edited listing';
 assert (select farmer_id from enquiries)='00000000-0000-0000-0000-00000000000f','farmer not set'; end$$;
set test.uid='00000000-0000-0000-0000-00000000000f';
do $$declare n int; begin update enquiries set status='accepted'; get diagnostics n=row_count; assert n=1,'farmer cannot accept'; end$$;
set test.uid='';  set role anon;
do $$begin assert (select count(*) from enquiries)=0,'enquiry leak'; assert (select count(*) from profiles)=0,'profile leak'; assert (select count(*) from product_listings)=1,'public listing'; end$$;
\echo ALL RLS CHECKS PASSED
