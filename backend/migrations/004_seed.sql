-- 004_seed.sql
-- Demo seed data for Kin8ix E-Commerce. Safe to run once.

-- Categories ---------------------------------------------------------------
INSERT INTO categories (name, slug, sort_order, is_active) VALUES
  ('Phones','phones',1,true),
  ('Tablets','tablets',2,true),
  ('Laptops','laptops',3,true),
  ('Gaming','gaming',4,true),
  ('Audio','audio',5,true),
  ('Wearables','wearables',6,true),
  ('Accessories','accessories',7,true),
  ('Cameras','cameras',8,true),
  ('Smart Home','smart-home',9,true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (parent_id, name, slug, sort_order, is_active)
SELECT p.id, v.name, v.slug, v.sort_order, true
FROM (VALUES
  ('gaming','Consoles','gaming-consoles',1),
  ('gaming','Games','gaming-games',2),
  ('gaming','Gaming Accessories','gaming-accessories',3),
  ('audio','Speakers','audio-speakers',1),
  ('audio','Headphones','audio-headphones',2),
  ('audio','Earbuds','audio-earbuds',3),
  ('accessories','Chargers','accessories-chargers',1),
  ('accessories','Cases','accessories-cases',2),
  ('accessories','Cables','accessories-cables',3),
  ('accessories','Power Banks','accessories-power-banks',4)
) AS v(parent_slug, name, slug, sort_order)
JOIN categories p ON p.slug = v.parent_slug
ON CONFLICT (slug) DO NOTHING;

-- Brands -------------------------------------------------------------------
INSERT INTO brands (name, slug, is_active) VALUES
  ('Apple','apple',true),
  ('Samsung','samsung',true),
  ('Tecno','tecno',true),
  ('Infinix','infinix',true),
  ('Xiaomi','xiaomi',true),
  ('HP','hp',true),
  ('Dell','dell',true),
  ('Lenovo','lenovo',true),
  ('Sony','sony',true),
  ('Microsoft','microsoft',true),
  ('JBL','jbl',true),
  ('Anker','anker',true),
  ('Oraimo','oraimo',true),
  ('Nintendo','nintendo',true),
  ('Canon','canon',true),
  ('Google','google',true),
  ('Amazon','amazon',true)
ON CONFLICT (slug) DO NOTHING;

-- Products -----------------------------------------------------------------
INSERT INTO products (
  name, slug, sku, brand_id, category_id, short_description, description,
  price_kobo, compare_at_price_kobo, stock_quantity, low_stock_threshold,
  status, is_featured, is_new, is_flash_deal, flash_deal_ends_at, sales_count
)
SELECT v.name, v.slug, v.sku, b.id, c.id, v.short, v.descr,
       v.price::bigint, NULLIF(v.compare,'')::bigint, v.stock, 5,
       'published', v.feat, v.new, v.flash,
       CASE WHEN v.flash THEN now() + interval '7 days' ELSE NULL END,
       v.sales
FROM (VALUES
  ('iPhone 15 Pro Max 256GB','iphone-15-pro-max-256gb','APP-IP15PM-256','apple','phones','Titanium, A17 Pro, 48MP camera.','A flagship iPhone with a strong titanium frame, USB-C and the A17 Pro chip for gaming and pro photography.',189990000,'204990000',12,true,true,true,140),
  ('iPhone 15 128GB','iphone-15-128gb','APP-IP15-128','apple','phones','Dynamic Island and USB-C.','The iPhone 15 brings a 48MP main camera, USB-C and Dynamic Island in a durable colour-infused glass design.',119990000,'129990000',25,true,true,false,98),
  ('iPhone 14 128GB','iphone-14-128gb','APP-IP14-128','apple','phones','Reliable everyday iPhone.','A dependable iPhone with excellent battery life, a 12MP dual camera and a bright OLED display.',94990000,'',18,false,false,true,210),
  ('Samsung Galaxy S24 Ultra','samsung-galaxy-s24-ultra','SAM-S24U-256','samsung','phones','200MP camera and S Pen.','Samsung flagship with a 200MP camera, built-in S Pen, Galaxy AI features and a titanium frame.',164990000,'179990000',9,true,true,false,76),
  ('Samsung Galaxy A55','samsung-galaxy-a55','SAM-A55-128','samsung','phones','Premium mid-range with AMOLED.','A mid-range Samsung with a bright Super AMOLED screen, 50MP OIS camera and all-day battery.',38990000,'',30,false,true,false,320),
  ('Samsung Galaxy Z Flip 5','samsung-galaxy-z-flip5','SAM-ZFLIP5','samsung','phones','Foldable that fits your pocket.','A compact foldable with a large Flex Window cover screen and a crease-resistant main display.',124990000,'134990000',7,true,false,false,54),
  ('Tecno Camon 30','tecno-camon-30','TEC-CAM30','tecno','phones','Big display, big battery.','A value phone with a large AMOLED display, 50MP camera and 5000mAh battery.',28990000,'32990000',40,false,true,true,180),
  ('Infinix Note 40 Pro','infinix-note-40-pro','INF-N40P','infinix','phones','Fast charging and smooth display.','The Infinix Note 40 Pro offers 45W fast charging, a 120Hz AMOLED display and a 108MP camera.',24990000,'',35,false,true,false,150),
  ('Xiaomi Redmi Note 13 Pro','xiaomi-redmi-note-13-pro','XIA-RN13P','xiaomi','phones','200MP camera value champion.','A 200MP camera, 120Hz AMOLED display and fast charging at a competitive price.',26990000,'29990000',50,false,false,false,265),
  ('Xiaomi 14','xiaomi-14','XIA-MI14','xiaomi','phones','Leica optics and Snapdragon power.','The Xiaomi 14 pairs Leica-tuned cameras with the Snapdragon 8 Gen 3 for flagship performance.',89990000,'',14,false,true,false,42),
  ('iPad Pro 11-inch M4','ipad-pro-11-m4','APP-IPP11M4','apple','tablets','Ultra-thin pro tablet.','Apple iPad Pro with the M4 chip, an Ultra Retina XDR display and pro-grade performance.',149990000,'159990000',8,true,true,false,33),
  ('iPad Air 11-inch','ipad-air-11','APP-IPA11','apple','tablets','Light, fast, versatile.','The iPad Air with M2 chip, Apple Pencil support and a light design for work and play.',84990000,'',16,false,true,false,61),
  ('Samsung Galaxy Tab S9','samsung-galaxy-tab-s9','SAM-TABS9','samsung','tablets','AMOLED tablet with S Pen.','A premium Android tablet with a vibrant AMOLED display, S Pen included and IP68 water resistance.',109990000,'119990000',11,true,false,false,39),
  ('Xiaomi Pad 6','xiaomi-pad-6','XIA-PAD6','xiaomi','tablets','High refresh tablet for less.','A 144Hz display, Snapdragon 870 and a slim metal body make the Pad 6 great for media and study.',44990000,'',22,false,false,true,88),
  ('MacBook Air 13-inch M3','macbook-air-13-m3','APP-MBA13M3','apple','laptops','Thin, light, all-day battery.','The M3 MacBook Air is fanless, fast and lasts all day — perfect for work, study and travel.',149990000,'',10,true,true,false,57),
  ('MacBook Pro 14-inch M3','macbook-pro-14-m3','APP-MBP14M3','apple','laptops','Pro power for creators.','The 14-inch MacBook Pro with M3 Pro chip, Liquid Retina XDR display and pro connectivity.',289990000,'',5,true,false,false,24),
  ('HP Spectre x360 14','hp-spectre-x360-14','HP-SPX360','hp','laptops','Convertible premium ultrabook.','A 2-in-1 premium laptop with a 2.8K OLED touchscreen, Intel Core Ultra and long battery life.',224990000,'239990000',6,true,false,false,18),
  ('Dell XPS 13','dell-xps-13','DELL-XPS13','dell','laptops','Compact Windows ultrabook.','The XPS 13 combines a stunning InfinityEdge display with a compact, premium chassis.',199990000,'',9,false,false,true,29),
  ('Lenovo ThinkPad X1 Carbon','lenovo-thinkpad-x1-carbon','LEN-X1C','lenovo','laptops','Business-class durability.','A lightweight business laptop with a legendary keyboard, robust security and all-day battery.',239990000,'',7,false,false,false,15),
  ('HP Pavilion 15','hp-pavilion-15','HP-PAV15','hp','laptops','Everyday student laptop.','A reliable everyday laptop for school and office work with a full-size keyboard and fast SSD.',74990000,'84990000',28,false,false,false,120),
  ('PlayStation 5 Slim','playstation-5-slim','SON-PS5SLIM','sony','gaming-consoles','Next-gen console, slimmer.','The PS5 Slim delivers lightning-fast loading, ray tracing and an incredible games library.',98990000,'104990000',13,true,false,true,210),
  ('Xbox Series X','xbox-series-x','MS-XBSX','microsoft','gaming-consoles','Powerful 4K gaming.','The most powerful Xbox ever, with 12 teraflops of power and Quick Resume.',89990000,'',10,false,false,false,95),
  ('Nintendo Switch OLED','nintendo-switch-oled','NIN-NSWOLED','nintendo','gaming-consoles','Play at home or on the go.','A vivid 7-inch OLED screen, enhanced audio and a wide dock for TV play.',44990000,'47990000',17,false,true,false,140),
  ('PS5 DualSense Controller','ps5-dualsense-controller','SON-DUALSENSE','sony','gaming-accessories','Haptic feedback controller.','The DualSense controller brings adaptive triggers and immersive haptic feedback to PS5.',12990000,'',40,false,false,false,330),
  ('Xbox Wireless Controller','xbox-wireless-controller','MS-XBXCTRL','microsoft','gaming-accessories','Comfortable wireless control.','A refined Xbox controller with textured grips, hybrid D-pad and Bluetooth.',10990000,'',45,false,false,false,280),
  ('EA Sports FC 25 (PS5)','ea-sports-fc-25-ps5','GAME-FC25-PS5','sony','gaming-games','Football, reimagined.','EA Sports FC 25 delivers refined gameplay, Ultimate Team and new tactical depth.',9900000,'',33,false,true,false,410),
  ('Marvel Spider-Man 2 (PS5)','spider-man-2-ps5','GAME-SPM2-PS5','sony','gaming-games','Swing across New York.','Play as Peter Parker and Miles Morales in a cinematic open-world adventure.',8990000,'',26,false,false,false,190),
  ('JBL Charge 5 Speaker','jbl-charge-5','JBL-CHARGE5','jbl','audio-speakers','Bold sound, built to travel.','A portable Bluetooth speaker with deep bass, IP67 waterproofing and a built-in power bank.',18990000,'21990000',20,true,false,true,175),
  ('JBL Flip 6','jbl-flip-6','JBL-FLIP6','jbl','audio-speakers','Compact party speaker.','Bold JBL Original Pro Sound in a rugged, waterproof portable speaker.',12990000,'',34,false,false,false,230),
  ('Sony WH-1000XM5','sony-wh-1000xm5','SON-WH1000XM5','sony','audio-headphones','Industry-leading noise cancelling.','Sony over-ear headphones with exceptional noise cancellation, comfort and battery life.',44990000,'49990000',12,true,false,false,88),
  ('Apple AirPods Pro 2','apple-airpods-pro-2','APP-APP2','apple','audio-earbuds','Active noise cancelling earbuds.','AirPods Pro with adaptive audio, USB-C charging and excellent transparency mode.',38990000,'',30,true,false,false,260),
  ('Samsung Galaxy Buds3 Pro','samsung-galaxy-buds3-pro','SAM-BUDS3P','samsung','audio-earbuds','Crisp sound, smart ANC.','Galaxy Buds3 Pro offer rich sound, adaptive noise cancelling and a comfortable fit.',27990000,'',24,false,true,false,95),
  ('Oraimo FreePods 4','oraimo-freepods-4','ORA-FP4','oraimo','audio-earbuds','Affordable ANC earbuds.','Great-value wireless earbuds with active noise cancellation and long battery life.',8900000,'',60,false,false,false,540),
  ('Apple Watch Series 9','apple-watch-series-9','APP-WS9','apple','wearables','Health and fitness on your wrist.','Apple Watch Series 9 with a brighter display, Double Tap gesture and advanced health sensors.',64990000,'69990000',14,true,false,false,72),
  ('Samsung Galaxy Watch6','samsung-galaxy-watch6','SAM-GW6','samsung','wearables','Sleek smartwatch with health tracking.','Galaxy Watch6 tracks sleep, workouts and heart health with a bright AMOLED display.',44990000,'',18,false,false,false,58),
  ('Xiaomi Smart Band 8','xiaomi-smart-band-8','XIA-SB8','xiaomi','wearables','Light fitness tracker.','A lightweight band with a large AMOLED display, 16-day battery and 150+ workout modes.',6900000,'',70,false,true,true,620),
  ('Anker 737 Power Bank','anker-737-power-bank','ANK-737','anker','accessories-power-banks','24,000mAh fast charging.','A high-capacity power bank with 140W output, a smart display and enough juice for laptops.',12990000,'',25,false,false,false,140),
  ('Oraimo 20000mAh Power Bank','oraimo-20000-power-bank','ORA-PB20','oraimo','accessories-power-banks','Reliable everyday power.','A 20,000mAh power bank with fast charging and dual outputs for phones and tablets.',3900000,'',80,false,false,false,390),
  ('Anker 65W GaN Charger','anker-65w-gan-charger','ANK-65W','anker','accessories-chargers','Small charger, big power.','A compact 65W GaN charger that powers laptops, tablets and phones from one brick.',5900000,'',55,false,false,false,240),
  ('Oraimo 18W Fast Charger','oraimo-18w-charger','ORA-18W','oraimo','accessories-chargers','Fast, affordable charging.','An 18W fast charger with a durable cable for everyday use.',1900000,'',120,false,false,false,700),
  ('Apple MagSafe Case (iPhone 15)','apple-magsafe-case-ip15','APP-MSCASE15','apple','accessories-cases','Official clear MagSafe case.','A clear Apple case with MagSafe magnets for a secure, slim fit.',8900000,'',22,false,false,false,66),
  ('Samsung Clear Case (S24)','samsung-clear-case-s24','SAM-CASE-S24','samsung','accessories-cases','Slim clear protection.','A transparent Samsung case that shows off your phone while protecting it.',2900000,'',48,false,false,false,110),
  ('Anker USB-C to USB-C Cable','anker-usbc-cable','ANK-USBC','anker','accessories-cables','Durable 100W cable.','A braided USB-C cable rated for 100W charging and fast data transfer.',2500000,'',150,false,false,false,480),
  ('Canon EOS R50 Camera','canon-eos-r50','CAN-R50','canon','cameras','Mirrorless creator camera.','A lightweight mirrorless camera with 4K video, fast autofocus and a flip screen.',189990000,'',6,true,true,false,21),
  ('Sony Alpha ZV-E10','sony-alpha-zv-e10','SON-ZVE10','sony','cameras','Vlogging made easy.','A creator-focused mirrorless camera with a flip screen, directional mic and 4K video.',149990000,'',8,false,false,false,34),
  ('Google Nest Mini','google-nest-mini','GOO-NESTMINI','google','smart-home','Smart speaker for any room.','A compact smart speaker with Google Assistant for music, timers and smart home control.',18990000,'',19,false,false,false,80),
  ('Xiaomi Smart Air Purifier 4','xiaomi-air-purifier-4','XIA-AP4','xiaomi','smart-home','Clean air, quiet operation.','A smart air purifier with a HEPA filter, app control and real-time air quality display.',39990000,'',12,false,true,false,27),
  ('Amazon Echo Dot','amazon-echo-dot','AMA-ECHODOT','amazon','smart-home','Alexa in a small package.','The Echo Dot delivers clear sound and Alexa voice control in a compact design.',15990000,'',26,false,false,false,100)
) AS v(name, slug, sku, brand_slug, category_slug, short, descr, price, compare, stock, feat, new, flash, sales)
JOIN brands b ON b.slug = v.brand_slug
JOIN categories c ON c.slug = v.category_slug
ON CONFLICT (slug) DO NOTHING;

-- Product images -----------------------------------------------------------
WITH ranked AS (
  SELECT id, name, row_number() OVER (ORDER BY slug) AS rn FROM products
), pool AS (
  SELECT ARRAY[
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/cld-sample.jpg',
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/cld-sample-2.jpg',
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/cld-sample-3.jpg',
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/cld-sample-4.jpg',
    'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/cld-sample-5.jpg'
  ] AS urls
)
INSERT INTO product_images (product_id, url, alt_text, sort_order, is_primary)
SELECT r.id,
       p.urls[1 + ((r.rn + g.i - 2) % array_length(p.urls, 1))],
       r.name || ' — demo image ' || g.i,
       g.i - 1,
       g.i = 1
FROM ranked r
CROSS JOIN pool p
CROSS JOIN generate_series(1, 3) AS g(i)
WHERE NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = r.id);

-- Product specs ------------------------------------------------------------
INSERT INTO product_specs (product_id, spec_key, spec_value, sort_order)
SELECT p.id, s.k, s.v, s.ord
FROM products p
CROSS JOIN LATERAL (VALUES
  ('Warranty','1 year manufacturer warranty',0),
  ('Condition','Brand new, sealed',1),
  ('Delivery','Nationwide delivery available',2)
) AS s(k, v, ord)
WHERE NOT EXISTS (SELECT 1 FROM product_specs ps WHERE ps.product_id = p.id);

INSERT INTO product_specs (product_id, spec_key, spec_value, sort_order)
SELECT p.id, 'Brand', b.name, 3
FROM products p JOIN brands b ON b.id = p.brand_id
WHERE NOT EXISTS (
  SELECT 1 FROM product_specs ps WHERE ps.product_id = p.id AND ps.spec_key = 'Brand'
);

-- Variants -----------------------------------------------------------------
INSERT INTO product_variants (product_id, name, sku, price_kobo, stock_quantity, is_active)
SELECT p.id, v.name, v.sku, NULLIF(v.price,'')::bigint, v.stock, true
FROM (VALUES
  ('iphone-15-pro-max-256gb','256GB / Natural Titanium','APP-IP15PM-256-NT',NULL,6),
  ('iphone-15-pro-max-256gb','512GB / Blue Titanium','APP-IP15PM-512-BT','209990000',6),
  ('iphone-15-128gb','128GB / Black','APP-IP15-128-BK',NULL,15),
  ('iphone-15-128gb','256GB / Blue','APP-IP15-256-BL','129990000',10),
  ('samsung-galaxy-s24-ultra','256GB / Titanium Black','SAM-S24U-256-BK',NULL,5),
  ('samsung-galaxy-s24-ultra','512GB / Titanium Gray','SAM-S24U-512-GY','174990000',4),
  ('macbook-air-13-m3','8GB / 256GB / Midnight','APP-MBA13-8-256-MN',NULL,6),
  ('macbook-air-13-m3','16GB / 512GB / Starlight','APP-MBA13-16-512-ST','179990000',4),
  ('playstation-5-slim','Disc Edition','SON-PS5SLIM-DISC',NULL,8),
  ('playstation-5-slim','Digital Edition','SON-PS5SLIM-DIGITAL','89990000',5)
) AS v(product_slug, name, sku, price, stock)
JOIN products p ON p.slug = v.product_slug
ON CONFLICT (sku) DO NOTHING;

-- Delivery zones (36 states + FCT) -----------------------------------------
INSERT INTO delivery_zones (state, fee_kobo, estimated_days_min, estimated_days_max, is_active, cod_allowed) VALUES
  ('Abia',350000,2,4,true,true),
  ('Adamawa',450000,3,6,true,true),
  ('Akwa Ibom',400000,2,5,true,true),
  ('Anambra',350000,2,4,true,true),
  ('Bauchi',450000,3,6,true,true),
  ('Bayelsa',450000,3,6,true,false),
  ('Benue',400000,2,5,true,true),
  ('Borno',500000,4,7,true,false),
  ('Cross River',450000,3,6,true,true),
  ('Delta',350000,2,4,true,true),
  ('Ebonyi',400000,2,5,true,true),
  ('Edo',350000,2,4,true,true),
  ('Ekiti',350000,2,4,true,true),
  ('Enugu',350000,2,4,true,true),
  ('FCT',250000,1,3,true,true),
  ('Gombe',450000,3,6,true,true),
  ('Imo',350000,2,4,true,true),
  ('Jigawa',450000,3,6,true,true),
  ('Kaduna',400000,2,5,true,true),
  ('Kano',400000,2,5,true,true),
  ('Katsina',450000,3,6,true,true),
  ('Kebbi',450000,3,6,true,true),
  ('Kogi',400000,2,5,true,true),
  ('Kwara',350000,2,4,true,true),
  ('Lagos',150000,1,2,true,true),
  ('Nasarawa',400000,2,5,true,true),
  ('Niger',400000,2,5,true,true),
  ('Ogun',200000,1,3,true,true),
  ('Ondo',350000,2,4,true,true),
  ('Osun',350000,2,4,true,true),
  ('Oyo',300000,2,4,true,true),
  ('Plateau',400000,2,5,true,true),
  ('Rivers',400000,2,5,true,true),
  ('Sokoto',450000,3,6,true,true),
  ('Taraba',450000,3,6,true,true),
  ('Yobe',500000,4,7,true,false),
  ('Zamfara',450000,3,6,true,true)
ON CONFLICT (state) DO NOTHING;

-- Coupons ------------------------------------------------------------------
INSERT INTO coupons (code, type, value, min_order_kobo, max_discount_kobo, usage_limit, per_user_limit, starts_at, ends_at, is_active) VALUES
  ('WELCOME10','percent',10,5000000,20000000,1000,1,now(),now() + interval '365 days',true),
  ('KING5000','fixed',500000,10000000,NULL,500,1,now(),now() + interval '365 days',true),
  ('SAVE15','percent',15,20000000,50000000,200,1,now(),now() + interval '365 days',true)
ON CONFLICT (code) DO NOTHING;

-- Pages --------------------------------------------------------------------
INSERT INTO pages (slug, title, content, is_published, meta_title, meta_description) VALUES
  ('about','About Kin8ix E-Commerce',
   '<p>Kin8ix E-Commerce is a Nigerian retailer of authentic consumer gadgets. We serve customers nationwide with phones, tablets, laptops, gaming consoles, audio products, wearables and accessories.</p><p>Our mission is simple: make premium technology accessible, authentic and easy to buy. Every order is backed by real support and secure payment.</p>',
   true,'About Kin8ix E-Commerce','Learn about Kin8ix E-Commerce, Nigeria''s home of authentic gadgets.'),
  ('faq','Frequently Asked Questions',
   '<p>Find answers to common questions about ordering, delivery, payments and returns.</p><h2>Are your products original?</h2><p>Yes. We sell authentic, brand-new products with manufacturer warranties where applicable.</p><h2>Do you deliver nationwide?</h2><p>Yes, we deliver to all 36 states and the FCT. Delivery fees and timelines are calculated at checkout.</p>',
   true,'FAQ — Kin8ix E-Commerce','Answers to common questions about orders, delivery and payments.'),
  ('shipping-delivery','Shipping & Delivery',
   '<p>We deliver across Nigeria. Delivery fees are determined by your state and shown at checkout before you pay. Orders are typically dispatched within 1 business day.</p><p>You can track your order anytime from the <a href="/track-order.html">order tracking page</a>.</p>',
   true,'Shipping & Delivery — Kin8ix E-Commerce','Delivery timelines, fees and tracking information.'),
  ('returns','Returns Policy',
   '<p>If you receive a damaged or incorrect item, contact us within 48 hours of delivery with photos. Approved returns are refunded or replaced.</p><p>Items must be unused and in their original packaging unless faulty.</p>',
   true,'Returns Policy — Kin8ix E-Commerce','How returns, refunds and replacements work.'),
  ('privacy','Privacy Policy',
   '<p>We collect only the information needed to process your order and provide support, such as your name, contact details and delivery address. We never sell your data.</p><p>Payments are processed securely by Paystack; we never store card details. You may request account deletion at any time from your account page.</p>',
   true,'Privacy Policy — Kin8ix E-Commerce','How we collect, use and protect your personal data.'),
  ('terms','Terms of Service',
   '<p>By using this website you agree to these terms. Product availability, prices and promotions may change without notice. All prices are in Nigerian Naira (NGN).</p><p>Orders are subject to stock availability and payment verification.</p>',
   true,'Terms of Service — Kin8ix E-Commerce','The terms that govern use of our store.')
ON CONFLICT (slug) DO NOTHING;

-- FAQs ---------------------------------------------------------------------
INSERT INTO faqs (question, answer, sort_order, is_active)
SELECT v.q, v.a, v.ord, true
FROM (VALUES
  ('Are your products authentic?','Yes — every product is brand new and authentic, sourced from trusted channels.',1),
  ('How long does delivery take?','Lagos and Abuja usually arrive in 1–3 days. Other states take 2–7 days.',2),
  ('Which payment methods do you accept?','We accept card and bank transfer via Paystack, plus Pay on Delivery in eligible states.',3),
  ('Can I return an item?','Yes, damaged or incorrect items can be returned within 48 hours of delivery.',4),
  ('Do you offer warranties?','Most products include a manufacturer warranty. See the product page for details.',5),
  ('How do I track my order?','Use the tracking page with your order number and email address.',6)
) AS v(q, a, ord)
WHERE NOT EXISTS (SELECT 1 FROM faqs);

-- Trust badges -------------------------------------------------------------
INSERT INTO trust_badges (icon, title, description, sort_order, is_active)
SELECT v.icon, v.title, v.description, v.ord, true
FROM (VALUES
  ('shield','Authentic Products','100% genuine gadgets with warranty.',1),
  ('truck','Fast Delivery','Nationwide delivery in days, not weeks.',2),
  ('lock','Secure Payment','Pay safely with Paystack.',3),
  ('headset','Real Support','We are here to help before and after you buy.',4)
) AS v(icon, title, description, ord)
WHERE NOT EXISTS (SELECT 1 FROM trust_badges);

-- Banners ------------------------------------------------------------------
INSERT INTO banners (image_desktop_url, image_mobile_url, heading, subheading, button_text, button_link, sort_order, is_active)
SELECT v.d, v.m, v.h, v.s, v.bt, v.bl, v.ord, true
FROM (VALUES
  ('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_1400/cld-sample.jpg','https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/cld-sample.jpg','Big savings on flagship phones','Latest iPhones, Samsungs and more — authentic and ready to ship.','Shop Phones','/shop.html?category=phones',1),
  ('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_1400/cld-sample-2.jpg','https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/cld-sample-2.jpg','Level up your gaming','Consoles, games and accessories for every player.','Shop Gaming','/shop.html?category=gaming',2),
  ('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_1400/cld-sample-3.jpg','https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/cld-sample-3.jpg','Sound that moves you','Headphones, speakers and earbuds from top brands.','Shop Audio','/shop.html?category=audio',3)
) AS v(d, m, h, s, bt, bl, ord)
WHERE NOT EXISTS (SELECT 1 FROM banners);

-- Home sections ------------------------------------------------------------
INSERT INTO home_sections (key, title, is_enabled, sort_order) VALUES
  ('featured_categories','Shop by Category',true,1),
  ('flash_deals','Flash Deals',true,2),
  ('new_arrivals','New Arrivals',true,3),
  ('best_sellers','Best Sellers',true,4),
  ('brand_strip','Shop by Brand',true,5),
  ('trust_badges','Why Shop With Us',true,6)
ON CONFLICT (key) DO NOTHING;

-- Site settings ------------------------------------------------------------
INSERT INTO site_settings (id, public, private) VALUES (1, '{
  "general": {
    "storeName": "Kin8ix E-Commerce",
    "tagline": "Premium gadgets, delivered nationwide.",
    "logoLight": "", "logoDark": "", "favicon": "",
    "currencySymbol": "₦", "timezone": "Africa/Lagos",
    "maintenanceMode": false,
    "maintenanceMessage": "We are performing scheduled maintenance. Please check back soon."
  },
  "contact": {
    "supportEmail": "kinetix.technologies.web@gmail.com",
    "adminEmails": "kinetix.technologies.web@gmail.com",
    "phones": ["+234 800 000 0000"],
    "whatsapp": "2348000000000",
    "address": "12 Marina Road, Lagos Island, Lagos, Nigeria",
    "mapsLink": "https://maps.google.com/?q=Lagos",
    "businessHours": "Mon–Sat, 9:00 AM – 7:00 PM"
  },
  "social": {
    "facebook": "", "instagram": "", "x": "", "tiktok": "",
    "youtube": "", "linkedin": "", "telegram": "", "whatsappChannel": ""
  },
  "appearance": {
    "primaryColor": "#0B1220", "secondaryColor": "#D4A017", "accentColor": "#D4A017",
    "announcementBar": {"text": "Free delivery in Lagos on orders over ₦500,000", "link": "/shop.html", "enabled": true},
    "footerAbout": "Kin8ix E-Commerce is Nigeria''s home of authentic gadgets — phones, laptops, consoles, audio and more.",
    "footerLinks": [
      {"label": "About Us", "href": "/page.html?slug=about"},
      {"label": "Contact", "href": "/contact.html"},
      {"label": "Track Order", "href": "/track-order.html"}
    ]
  },
  "seo": {
    "metaTitle": "Kin8ix E-Commerce — Phones, Laptops, Consoles & Gadgets in Nigeria",
    "metaDescription": "Shop authentic phones, tablets, laptops, gaming consoles, audio and accessories at Kin8ix E-Commerce. Fast nationwide delivery and secure payment.",
    "shareImage": "", "gaId": "", "metaPixelId": ""
  },
  "commerce": {
    "lowStockThreshold": 5, "maxQtyPerOrder": 10, "orderAutoCancelMinutes": 60,
    "enableWishlist": true, "enableCoupons": true, "enablePickup": true,
    "pickupAddress": "Kin8ix E-Commerce, 12 Marina Road, Lagos Island, Lagos"
  },
  "payments": {
    "enablePaystack": true, "paystackPublicKey": "", "enableCod": true,
    "codRestrictedStates": ["Bayelsa", "Borno", "Yobe"],
    "bankTransferInstructions": "",
    "turnstileSiteKey": "1x00000000000000000000AA"
  },
  "emails": {"senderName": "Kin8ix E-Commerce", "replyTo": "kinetix.technologies.web@gmail.com"},
  "legal": {
    "cookieBannerText": "We use cookies to remember your cart and improve your shopping experience.",
    "termsSlug": "terms", "privacySlug": "privacy"
  }
}'::jsonb, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;
