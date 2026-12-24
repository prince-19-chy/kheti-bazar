const express=require('express'),rateLimit=require('express-rate-limit'),{randomUUID}=require('crypto'),{createClient}=require('@supabase/supabase-js');
const {SUPABASE_URL:URL_,SUPABASE_ANON_KEY:ANON,SUPABASE_SERVICE_ROLE_KEY:SERVICE}=process.env;
const client=(key,token)=>createClient(URL_,key,{auth:{persistSession:false,autoRefreshToken:false},global:token?{headers:{Authorization:`Bearer ${token}`}}:{}});
const app=express(); app.set('trust proxy',1);
app.use(express.json({limit:'3mb'}));
app.use('/api',rateLimit({windowMs:60000,max:120}));
app.use('/api/auth',rateLimit({windowMs:60000,max:10}));
const fail=(m,s=400)=>{throw Object.assign(new Error(m),{status:s})};
const run=async q=>{const {data,error,count}=await q; if(error){console.error(error);fail(error.code==='23505'?'Already exists':'Request not allowed or invalid')} return count??data};
const h=fn=>(req,res,next)=>fn(req).then(data=>res.json({ok:true,data})).catch(next);
// rules: s=text, n=positive number, d=date; trailing ? = optional
const pick=(body,rules)=>Object.fromEntries(Object.entries(rules).flatMap(([k,r])=>{let v=body?.[k];
 if(v===undefined||v===''){if(r.endsWith('?'))return[];fail('Please fill all required fields')}
 if(r[0]==='n'){v=Number(v);if(!(v>0&&v<1e9))fail('Enter a valid number')}
 else{v=String(v).trim().slice(0,500);if(!v)fail('Please fill all required fields');if(r[0]==='d'&&isNaN(Date.parse(v)))fail('Invalid date')}
 return[[k,v]]}));
app.use('/api',async(req,res,next)=>{try{
 const token=(req.headers.authorization||'').replace('Bearer ','');
 req.db=client(ANON,token||null);
 if(token){const {data}=await req.db.auth.getUser(token);if(data.user){const {data:p}=await req.db.from('profiles').select('*').eq('id',data.user.id).single();if(p&&!p.is_suspended)req.user=p}
  if(!req.user)return res.status(401).json({ok:false,error:'Please log in again'})}
 next()}catch(e){next(e)}});
const need=(...roles)=>(req,res,next)=>!req.user?res.status(401).json({ok:false,error:'Please log in'}):roles.length&&!roles.includes(req.user.role)?res.status(403).json({ok:false,error:'Not allowed'}):next();
const page=(q,req)=>{const p=Math.max(1,+req.query.page||1);return q.range((p-1)*20,p*20-1)};
const session=({data,error})=>{if(error)fail(error.message,401);if(!data.session)fail('Check your email to confirm, then log in');return{token:data.session.access_token,refresh:data.session.refresh_token}};
const email=b=>pick(b,{email:'s',password:'s'});
app.post('/api/auth/register',h(async r=>{const c=email(r.body),m=pick(r.body,{full_name:'s',phone:'s',district:'s',role:'s'});if(c.password.length<8)fail('Password needs 8 characters');
 if(!['farmer','buyer'].includes(m.role))fail('Invalid role');return session(await r.db.auth.signUp({...c,options:{data:m}}))}));
app.post('/api/auth/login',h(async r=>session(await r.db.auth.signInWithPassword(email(r.body)))));
app.post('/api/auth/refresh',h(async r=>session(await r.db.auth.refreshSession({refresh_token:String(r.body.refresh)}))));
app.get('/api/profile',need(),h(async r=>r.user));
app.put('/api/profile',need(),h(r=>run(r.db.from('profiles').update(pick(r.body,{full_name:'s',phone:'s',district:'s',municipality:'s?'})).eq('id',r.user.id))));
app.get('/api/crops',h(r=>run(r.db.from('crops').select('*').eq('is_active',true).order('name_en'))));
app.post('/api/crops',need('admin'),h(r=>run(r.db.from('crops').insert(pick(r.body,{name_en:'s',name_ne:'s'})))));
app.get('/api/markets',h(r=>run(r.db.from('markets').select('*').eq('is_active',true).order('name'))));
app.post('/api/markets',need('admin'),h(r=>run(r.db.from('markets').insert({...pick(r.body,{name:'s',district:'s',municipality:'s?'}),is_verified:true}))));
for(const k of['markets','crops'])app.patch(`/api/${k}/:id/off`,need('admin'),h(r=>run(r.db.from(k).update({is_active:false}).eq('id',r.params.id))));
const PRICE='*,markets!inner(name,district),crops(name_en,name_ne)';
app.get('/api/prices',h(r=>{let q=r.db.from('market_prices').select(PRICE).neq('verification_status','rejected').order('recorded_at',{ascending:false}).order('created_at',{ascending:false});
 const {crop,district,markets,mine}=r.query;if(crop)q=q.eq('crop_id',crop);if(district)q=q.ilike('markets.district',district);if(markets)q=q.in('market_id',String(markets).split(','));if(mine&&r.user)q=q.eq('submitted_by',r.user.id);
 return run(q.limit(200))}));
const priceBody=b=>pick(b,{min_price:'n',max_price:'n',average_price:'n',unit:'s',recorded_at:'d'});
app.post('/api/prices',need('market_manager','admin'),h(r=>run(r.db.from('market_prices').insert({...priceBody(r.body),...pick(r.body,{market_id:'s',crop_id:'s'}),source_type:'manager',source_name:r.user.full_name,submitted_by:r.user.id}))));
app.put('/api/prices/:id',need('market_manager','admin'),h(async r=>{const d=await run(r.db.from('market_prices').update(priceBody(r.body)).eq('id',r.params.id).select());if(!d.length)fail('Not allowed',403);return d}));
app.get('/api/announcements',h(r=>run(r.db.from('announcements').select('*,markets(name)').eq('is_active',true).order('published_at',{ascending:false}).limit(10))));
app.post('/api/announcements',need('market_manager','admin'),h(r=>run(r.db.from('announcements').insert({...pick(r.body,{market_id:'s',title:'s',description:'s'}),created_by:r.user.id}))));
const LIST='*,crops(name_en,name_ne)';
const image=p=>p.image_path?`${URL_}/storage/v1/object/public/crops/${p.image_path}`:null;
const withImg=d=>d.map(p=>({...p,image_url:image(p)}));
app.get('/api/listings',h(async r=>{const {crop,district,municipality,min_qty,max_price,sort,mine,id}=r.query;let q=r.db.from('product_listings').select(LIST);
 if(mine){if(!r.user)fail('Please log in',401);q=q.eq('farmer_id',r.user.id)}else if(!(id&&r.user?.role==='admin'))q=q.eq('status','active').gt('expires_at',new Date().toISOString());
 if(id)q=q.eq('id',id);if(crop)q=q.eq('crop_id',crop);if(district)q=q.ilike('district',district);if(municipality)q=q.ilike('municipality',municipality);
 if(+min_qty)q=q.gte('quantity',+min_qty);if(+max_price)q=q.lte('expected_price',+max_price);
 q=sort==='price'?q.order('expected_price',{nullsFirst:false}):q.order('created_at',{ascending:false});
 return withImg(await run(page(q,r)))}));
const listing=b=>({expected_price:null,...pick(b,{crop_id:'s',quantity:'n',unit:'s',expected_price:'n?',district:'s',municipality:'s?',contact_phone:'s',description:'s?',harvest_date:'d?'})});
async function upload(r){if(!r.body.image)return{};const buf=Buffer.from(String(r.body.image).split(',')[1]||'','base64');
 if(buf[0]!==0xff||buf[1]!==0xd8||buf.length>2e6)fail('Invalid image');const path=`${r.user.id}/${randomUUID()}.jpg`;
 const {error}=await r.db.storage.from('crops').upload(path,buf,{contentType:'image/jpeg'});if(error)fail('Image upload failed');return{image_path:path}}
const changed=d=>d.length?d:fail('Not allowed',403);
app.post('/api/listings',need('farmer'),h(async r=>run(r.db.from('product_listings').insert({...listing(r.body),...await upload(r),farmer_id:r.user.id,price_unit:r.body.unit}))));
app.put('/api/listings/:id',need('farmer'),h(async r=>changed(await run(r.db.from('product_listings').update({...listing(r.body),...await upload(r),price_unit:r.body.unit,updated_at:new Date()}).eq('id',r.params.id).select()))));
app.patch('/api/listings/:id/status',need('farmer','admin'),h(async r=>{if(!['active','sold','removed'].includes(r.body.status))fail('Invalid status');return changed(await run(r.db.from('product_listings').update({status:r.body.status}).eq('id',r.params.id).select()))}));
app.post('/api/enquiries',need('buyer'),h(r=>run(r.db.from('enquiries').insert({...pick(r.body,{listing_id:'s',buyer_name:'s',contact:'s',required_quantity:'n',message:'s?'}),buyer_id:r.user.id}))));
app.get('/api/enquiries',need(),h(r=>run(page(r.db.from('enquiries').select('*,product_listings(unit,crops(name_en,name_ne))').order('created_at',{ascending:false}),r))));
app.patch('/api/enquiries/:id/status',need('farmer','admin'),h(async r=>{if(!['contacted','accepted','rejected','closed'].includes(r.body.status))fail('Invalid status');return changed(await run(r.db.from('enquiries').update({status:r.body.status,updated_at:new Date()}).eq('id',r.params.id).select()))}));
app.post('/api/reports',need(),h(r=>run(r.db.from('reports').insert({...pick(r.body,{listing_id:'s',reason:'s'}),reporter_id:r.user.id}))));
app.get('/api/admin/reports',need('admin'),h(r=>run(r.db.from('reports').select('*').order('created_at',{ascending:false}).limit(100))));
app.patch('/api/admin/reports/:id',need('admin'),h(r=>run(r.db.from('reports').update({status:'closed'}).eq('id',r.params.id))));
app.get('/api/admin/stats',need('admin'),h(async r=>Object.fromEntries(await Promise.all(['profiles','product_listings','enquiries','market_prices','reports'].map(async t=>[t,await run(r.db.from(t).select('*',{count:'exact',head:true}))])))));
app.get('/api/admin/users',need('admin'),h(r=>run(page(r.db.from('profiles').select('*').order('created_at',{ascending:false}),r))));
app.patch('/api/admin/users/:id/status',need('admin'),h(async r=>{const {role,is_suspended,market_id}=r.body,id=r.params.id,change={};
 if(id===r.user.id)fail('You cannot change your own account');
 if(['farmer','buyer','market_manager','admin'].includes(role))change.role=role;if(typeof is_suspended==='boolean')change.is_suspended=is_suspended;
 if(Object.keys(change).length)await run(client(SERVICE).from('profiles').update(change).eq('id',id));
 if(market_id)await run(r.db.from('markets').update({manager_id:id}).eq('id',market_id));
 await run(r.db.from('audit_logs').insert({actor_id:r.user.id,action:'update_user',entity_type:'profile',entity_id:id,details:r.body}));return true}));
app.use('/api',(req,res)=>res.status(404).json({ok:false,error:'Not found'}));
app.use((e,req,res,next)=>{if(!e.status)console.error(e);res.status(e.status||500).json({ok:false,error:e.status?e.message:'Server error'})});
module.exports=app;
