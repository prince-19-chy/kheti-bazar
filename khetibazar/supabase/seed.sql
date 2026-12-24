-- KhetiBazar — DEMONSTRATION DATA ONLY.
-- None of the market prices in this file are live market information.
-- Every price row is labelled source_type = 'demo' and source_name = 'Demo data (not live prices)'.
-- Run after 001_init.sql. Safe to run again: demo prices are replaced, not duplicated.

delete from market_prices
where source_type = 'demo' and source_name = 'Demo data (not live prices)';

insert into markets (name, district, municipality, address, is_verified) values
  ('Biratnagar Market', 'Morang', 'Biratnagar', 'Biratnagar Sub-Metropolitan City', true),
  ('Dharan Market', 'Sunsari', 'Dharan', 'Dharan Sub-Metropolitan City', true),
  ('Inaruwa Market', 'Sunsari', 'Inaruwa', 'Inaruwa Municipality', true),
  ('Birtamod Market', 'Jhapa', 'Birtamod', 'Birtamod Municipality', true),
  ('Itahari Market', 'Sunsari', 'Itahari', 'Itahari Sub-Metropolitan City', true)
on conflict (name, district) do nothing;

insert into crops (name_en, name_ne, category) values
  ('Tomato', 'गोलभेडा', 'vegetable'),
  ('Cauliflower', 'काउली', 'vegetable'),
  ('Potato', 'आलु', 'vegetable'),
  ('Onion', 'प्याज', 'vegetable'),
  ('Cabbage', 'बन्दा', 'vegetable'),
  ('Carrot', 'गाजर', 'vegetable'),
  ('Green Chilli', 'खुर्सानी', 'vegetable'),
  ('Cucumber', 'काँक्रो', 'vegetable')
on conflict (name_en) do nothing;

-- All prices are Nepalese rupees (NPR) per kilogram. Demonstration values only.
insert into market_prices (market_id, crop_id, min_price, max_price, average_price,
  unit, source_type, source_name, verification_status, recorded_at)
select m.id, c.id, v.min_price, v.max_price, v.average_price,
  'kg', 'demo', 'Demo data (not live prices)', 'unverified', current_date
from (values
  ('Biratnagar Market', 'Tomato', 42, 48, 45),
  ('Dharan Market', 'Tomato', 44, 52, 48),
  ('Inaruwa Market', 'Tomato', 40, 48, 44),
  ('Birtamod Market', 'Tomato', 38, 46, 42),
  ('Itahari Market', 'Tomato', 41, 49, 45),

  ('Biratnagar Market', 'Cauliflower', 55, 75, 65),
  ('Dharan Market', 'Cauliflower', 58, 80, 70),
  ('Inaruwa Market', 'Cauliflower', 50, 70, 60),
  ('Birtamod Market', 'Cauliflower', 52, 72, 62),
  ('Itahari Market', 'Cauliflower', 54, 74, 64),

  ('Biratnagar Market', 'Potato', 35, 45, 40),
  ('Dharan Market', 'Potato', 38, 48, 43),
  ('Inaruwa Market', 'Potato', 32, 42, 37),
  ('Birtamod Market', 'Potato', 34, 44, 39),
  ('Itahari Market', 'Potato', 36, 46, 41),

  ('Biratnagar Market', 'Onion', 60, 80, 70),
  ('Dharan Market', 'Onion', 65, 85, 75),
  ('Inaruwa Market', 'Onion', 55, 75, 65),
  ('Birtamod Market', 'Onion', 58, 78, 68),
  ('Itahari Market', 'Onion', 62, 82, 72),

  ('Biratnagar Market', 'Cabbage', 30, 42, 36),
  ('Dharan Market', 'Cabbage', 32, 45, 38),
  ('Inaruwa Market', 'Cabbage', 28, 38, 33),
  ('Birtamod Market', 'Cabbage', 29, 40, 35),
  ('Itahari Market', 'Cabbage', 30, 41, 36),

  ('Biratnagar Market', 'Carrot', 55, 70, 62),
  ('Dharan Market', 'Carrot', 58, 75, 66),
  ('Inaruwa Market', 'Carrot', 50, 66, 58),
  ('Birtamod Market', 'Carrot', 52, 68, 60),
  ('Itahari Market', 'Carrot', 54, 70, 62),

  ('Biratnagar Market', 'Green Chilli', 85, 115, 100),
  ('Dharan Market', 'Green Chilli', 90, 120, 105),
  ('Inaruwa Market', 'Green Chilli', 80, 110, 95),
  ('Birtamod Market', 'Green Chilli', 82, 112, 97),
  ('Itahari Market', 'Green Chilli', 85, 115, 100),

  ('Biratnagar Market', 'Cucumber', 40, 55, 48),
  ('Dharan Market', 'Cucumber', 42, 58, 50),
  ('Inaruwa Market', 'Cucumber', 38, 52, 45),
  ('Birtamod Market', 'Cucumber', 38, 54, 46),
  ('Itahari Market', 'Cucumber', 40, 56, 48)
) as v(market_name, crop_name, min_price, max_price, average_price)
join markets m on m.name = v.market_name
join crops c on c.name_en = v.crop_name;
