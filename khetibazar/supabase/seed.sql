insert into markets(name,district,is_verified) values('Biratnagar (Demo)','Morang',true),('Dharan (Demo)','Sunsari',true),('Inaruwa (Demo)','Sunsari',true),('Birtamod (Demo)','Jhapa',true);
insert into crops(name_en,name_ne) values('Tomato','गोलभेडा'),('Cauliflower','काउली'),('Potato','आलु'),('Onion','प्याज'),('Cabbage','बन्दा'),('Brinjal','भन्टा'),('Radish','मुला'),('Chilli','खुर्सानी');
insert into market_prices(market_id,crop_id,min_price,max_price,average_price,source_type,source_name)
select m.id,c.id,p-5,p+5,p,'demo','Demonstration data' from markets m cross join crops c cross join lateral(select 30+floor(random()*40) p where m.id is not null and c.id is not null) x;
