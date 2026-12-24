-- DEMONSTRATION DATA ONLY. Not real market prices.
insert into markets (name, district, municipality) values
 ('Biratnagar (demo)','Morang','Biratnagar'), ('Dharan (demo)','Sunsari','Dharan'),
 ('Inaruwa (demo)','Sunsari','Inaruwa'), ('Birtamod (demo)','Jhapa','Birtamod');
insert into crops (name_en, name_ne) values
 ('Tomato','गोलभेडा'), ('Cauliflower','काउली'), ('Potato','आलु'), ('Onion','प्याज'), ('Cabbage','बन्दा');
insert into market_prices (market_id, crop_id, min_price, max_price, average_price, unit, source_type, source_name)
select m.id, c.id, 38, 50, 44, 'kg', 'demo', 'Demo data' from markets m cross join crops c;
