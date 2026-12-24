-- Demo catalogue for the storefront schema.
--
-- This is sample data only, kept apart from 0005 (which copies the live
-- catalogue). Every row it creates carries metadata.seed = 'demo-2026-12',
-- so it can be removed in one statement without touching real products.
--
-- To remove everything this file added:
--   DELETE FROM storefront.products WHERE metadata->>'seed' = 'demo-2026-12';
--   DELETE FROM storefront.categories
--    WHERE name IN ('كتب أطفال', 'روايات وقصص', 'ألعاب تعليمية', 'مستلزمات مكتبية', 'عطور ومستحضرات');
--
-- Safe to re-run: fixed ids, and conflicts on any unique column are skipped.
BEGIN;

INSERT INTO storefront.categories (id, name, sort_order) VALUES
  ('3e10a7a0-73cd-43d2-897a-41e02f31dbf8', 'كتب أطفال', 1),
  ('e76fc8e3-f3db-40cd-93ac-ff22f16e3028', 'روايات وقصص', 2),
  ('b216d48d-fc97-40ed-8955-236fe99d5e2f', 'ألعاب تعليمية', 3),
  ('7e2798b4-ee52-4d7b-985b-838bde668c2f', 'مستلزمات مكتبية', 4),
  ('2db16a7f-4bae-4ab0-83ca-85148b421046', 'عطور ومستحضرات', 5)
ON CONFLICT (name) DO NOTHING;

INSERT INTO storefront.products (
  id, slug, name, description, price, compare_at_price, currency, brand, seller_name, badge,
  stock_quantity, weight_grams, is_featured, is_flash_deal, free_shipping, trusted_seller,
  category_id, image_url, images, metadata, is_published, published_at
) VALUES
  ('ff2b9fe0-ee9b-4ff7-a4cd-9478e43170f1', 'demo-hikayat-qamar', 'حكايات القمر الصغير',
   'مجموعة قصص مصورة للأطفال من 3 إلى 6 سنوات، ورق مقوى ورسومات ملوّنة تساعد الطفل على النوم بهدوء.',
   180.00, 220.00, 'EGP', 'دار القمر', 'دار القمر للنشر', 'الأكثر مبيعًا',
   40, 350, TRUE, FALSE, TRUE, TRUE,
   (SELECT id FROM storefront.categories WHERE name = 'كتب أطفال'),
   'https://picsum.photos/seed/demo-hikayat-qamar/800/800',
   '["https://picsum.photos/seed/demo-hikayat-qamar/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('16fd9a40-bfc5-4b9e-a3f5-855ffeee089f', 'demo-arqam-masria', 'أرقام وحكايات مصرية',
   'كتاب تعليمي يعلّم الأرقام العربية بأمثلة من البيئة المصرية، مع أنشطة تلوين في آخر كل صفحة.',
   95.00, NULL, 'EGP', 'دار القمر', 'دار القمر للنشر', NULL,
   60, 220, FALSE, FALSE, TRUE, TRUE,
   (SELECT id FROM storefront.categories WHERE name = 'كتب أطفال'),
   'https://picsum.photos/seed/demo-arqam-masria/800/800',
   '["https://picsum.photos/seed/demo-arqam-masria/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('4e95022b-2ba9-4aca-8370-a794423cde8e', 'demo-raml-wa-nahr', 'رواية الرمل والنهر',
   'رواية عربية معاصرة عن قرية على ضفة النهر تتغيّر مع بناء السد، 320 صفحة.',
   260.00, 300.00, 'EGP', 'منشورات الضفة', 'منشورات الضفة', 'إصدار جديد',
   25, 480, TRUE, FALSE, FALSE, TRUE,
   (SELECT id FROM storefront.categories WHERE name = 'روايات وقصص'),
   'https://picsum.photos/seed/demo-raml-wa-nahr/800/800',
   '["https://picsum.photos/seed/demo-raml-wa-nahr/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('5965dcbe-144f-4fb1-a378-be0b2b4986fe', 'demo-layali-alqahira', 'ليالي القاهرة القديمة',
   'مجموعة قصص قصيرة عن أحياء القاهرة القديمة، 180 صفحة، غلاف عادي.',
   150.00, NULL, 'EGP', 'منشورات الضفة', 'منشورات الضفة', NULL,
   35, 300, FALSE, FALSE, TRUE, FALSE,
   (SELECT id FROM storefront.categories WHERE name = 'روايات وقصص'),
   'https://picsum.photos/seed/demo-layali-alqahira/800/800',
   '["https://picsum.photos/seed/demo-layali-alqahira/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('003203da-a0f8-4010-813e-aebb95e992ea', 'demo-mokaaab-khashab', 'مكعبات خشب تعليمية 50 قطعة',
   'مكعبات خشب طبيعي بحروف وأرقام عربية، مناسبة من 3 سنوات، مع كيس تخزين قماشي.',
   320.00, 400.00, 'EGP', 'نجارة الأصيل', 'نجارة الأصيل', 'خصم',
   18, 900, TRUE, TRUE, TRUE, TRUE,
   (SELECT id FROM storefront.categories WHERE name = 'ألعاب تعليمية'),
   'https://picsum.photos/seed/demo-mokaaab-khashab/800/800',
   '["https://picsum.photos/seed/demo-mokaaab-khashab/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('68723151-ca3f-4189-b367-8f5c6bdd1866', 'demo-lughz-kalimat', 'لعبة الألغاز الكلامية',
   'لعبة جماعية من 2 إلى 6 لاعبين، 200 بطاقة كلمات عربية، للمنزل والسفر.',
   140.00, NULL, 'EGP', 'نجارة الأصيل', 'نجارة الأصيل', NULL,
   50, 450, FALSE, FALSE, TRUE, FALSE,
   (SELECT id FROM storefront.categories WHERE name = 'ألعاب تعليمية'),
   'https://picsum.photos/seed/demo-lughz-kalimat/800/800',
   '["https://picsum.photos/seed/demo-lughz-kalimat/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('96ee9711-3e07-48f3-973c-5ff0ee85edb1', 'demo-daftar-jayb-a5', 'دفتر جيب A5 جلد',
   'دفتر جيب 200 ورقة، جلد طبيعي، ورق أبيض 80 جرام، لون بني.',
   85.00, 110.00, 'EGP', 'مكتبة النيل', 'مكتبة النيل', NULL,
   120, 260, FALSE, FALSE, TRUE, TRUE,
   (SELECT id FROM storefront.categories WHERE name = 'مستلزمات مكتبية'),
   'https://picsum.photos/seed/demo-daftar-jayb-a5/800/800',
   '["https://picsum.photos/seed/demo-daftar-jayb-a5/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('b460f740-f657-4b36-83a4-1fa7c2bee7ba', 'demo-aqlam-jel-12', 'طقم أقلام جل 12 لون',
   'أقلام جل سريعة الجفاف، 0.7 مم، 12 لون في علبة معدنية.',
   65.00, NULL, 'EGP', 'مكتبة النيل', 'مكتبة النيل', NULL,
   200, 180, FALSE, TRUE, TRUE, TRUE,
   (SELECT id FROM storefront.categories WHERE name = 'مستلزمات مكتبية'),
   'https://picsum.photos/seed/demo-aqlam-jel-12/800/800',
   '["https://picsum.photos/seed/demo-aqlam-jel-12/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('464474c3-33c5-4e4e-9bb9-3dae3246eaec', 'demo-milaffat-muqaawa', 'ملف مستندات مقوّى A4',
   'ملف بغطاء مقوّى و40 جيب شفاف، يحفظ الشهادات والأوراق الرسمية.',
   70.00, 90.00, 'EGP', 'مكتبة النيل', 'مكتبة النيل', NULL,
   25, 300, FALSE, FALSE, FALSE, FALSE,
   (SELECT id FROM storefront.categories WHERE name = 'مستلزمات مكتبية'),
   'https://picsum.photos/seed/demo-milaffat-muqaawa/800/800',
   '["https://picsum.photos/seed/demo-milaffat-muqaawa/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('58415bd0-fde7-4842-b3ca-4f96652d84fd', 'demo-misk-abyad', 'مسك أبيض مركّز 12 مل',
   'عطر مسك أبيض زيتي بتركيز عالٍ، ثبات طويل، زجاجة 12 مل بغطاء دوّار.',
   220.00, 260.00, 'EGP', 'عطور الليل', 'عطور الليل', 'هدية',
   45, 90, TRUE, FALSE, TRUE, TRUE,
   (SELECT id FROM storefront.categories WHERE name = 'عطور ومستحضرات'),
   'https://picsum.photos/seed/demo-misk-abyad/800/800',
   '["https://picsum.photos/seed/demo-misk-abyad/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('c43b6209-746a-42b3-b180-8f78701c160f', 'demo-zayt-argan', 'زيت أرغان للشعر 100 مل',
   'زيت أرغان خام معصور على البارد، للشعر الجاف، زجاجة 100 مل بقطارة.',
   180.00, NULL, 'EGP', 'عطور الليل', 'عطور الليل', NULL,
   30, 150, FALSE, FALSE, TRUE, TRUE,
   (SELECT id FROM storefront.categories WHERE name = 'عطور ومستحضرات'),
   'https://picsum.photos/seed/demo-zayt-argan/800/800',
   '["https://picsum.photos/seed/demo-zayt-argan/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW()),

  ('976b2206-032e-4be2-a3e4-8273f4872f84', 'demo-saboun-zaatar', 'صابون زعتر طبيعي 3 قطع',
   'ثلاث قطع صابون زعتر بزيت الزيتون، مناسب للبشرة الحساسة، وزن القطعة 100 جرام.',
   95.00, 120.00, 'EGP', 'عطور الليل', 'عطور الليل', NULL,
   80, 320, FALSE, FALSE, TRUE, FALSE,
   (SELECT id FROM storefront.categories WHERE name = 'عطور ومستحضرات'),
   'https://picsum.photos/seed/demo-saboun-zaatar/800/800',
   '["https://picsum.photos/seed/demo-saboun-zaatar/800/800"]'::jsonb,
   '{"seed":"demo-2026-12"}'::jsonb, TRUE, NOW())
ON CONFLICT DO NOTHING;

COMMIT;
