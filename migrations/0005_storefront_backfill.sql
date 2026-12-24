-- Read-only backfill: copy what the live store shows today into the new
-- storefront schema so the public site is not empty after the switch.
--
-- Nothing here writes to, alters or drops an existing table. The old
-- tenant_* schemas, public.storefront_promotions and the settlement/order
-- tables stay exactly as they are; this migration only SELECTs from them and
-- INSERTs into storefront.*.
--
-- Safe to re-run: rows are matched by their original ids (products, promotions)
-- or by name (categories), and conflicts are skipped.
BEGIN;

-- 1) Categories: one global list, deduplicated by name.
DO $$
DECLARE
  v_company RECORD;
  v_schema TEXT;
BEGIN
  FOR v_company IN
    SELECT id, tenant_schema_name
    FROM public.companies
    WHERE status = 'active' AND tenant_schema_name IS NOT NULL
    ORDER BY created_at, id
  LOOP
    v_schema := v_company.tenant_schema_name;
    IF v_schema !~ '^tenant_[a-z0-9_]{1,54}$' THEN
      RAISE NOTICE 'Skipping company % with unexpected schema %', v_company.id, v_schema;
      CONTINUE;
    END IF;
    IF to_regclass(format('%I.categories', v_schema)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format($sql$
      INSERT INTO storefront.categories (name)
      SELECT DISTINCT btrim(cat.name)
      FROM %I.categories cat
      WHERE cat.name IS NOT NULL AND btrim(cat.name) <> ''
      ON CONFLICT (name) DO NOTHING
    $sql$, v_schema);
  END LOOP;
END;
$$;

-- 2) Products: published products only, keeping their original ids.
DO $$
DECLARE
  v_company RECORD;
  v_schema TEXT;
  v_inserted INTEGER;
BEGIN
  FOR v_company IN
    SELECT id, slug, display_name, tenant_schema_name
    FROM public.companies
    WHERE status = 'active' AND tenant_schema_name IS NOT NULL
    ORDER BY created_at, id
  LOOP
    v_schema := v_company.tenant_schema_name;
    IF v_schema !~ '^tenant_[a-z0-9_]{1,54}$' THEN
      RAISE NOTICE 'Skipping company % with unexpected schema %', v_company.id, v_schema;
      CONTINUE;
    END IF;
    IF to_regclass(format('%I.products', v_schema)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format($sql$
      INSERT INTO storefront.products (
        id, slug, name, description, price, compare_at_price, currency, brand, seller_name, badge,
        stock_quantity, weight_grams, is_featured, is_flash_deal, free_shipping, trusted_seller,
        category_id, image_url, images, metadata, is_published, published_at, created_at, updated_at
      )
      SELECT
        p.id,
        -- product slugs are unique per tenant, not across tenants
        left(coalesce(nullif(btrim(p.slug), ''), p.id::text), 60) || '-' || left($2::text, 8),
        p.name,
        coalesce(p.description, p.short_description),
        p.price,
        p.compare_at_price,
        coalesce(nullif(btrim(p.currency), ''), 'EGP'),
        p.brand,
        coalesce(p.seller_name, $3::text),
        p.badge,
        coalesce(p.stock_quantity, 0),
        p.weight_grams,
        coalesce(p.is_featured, FALSE),
        coalesce(p.is_flash_deal, FALSE),
        coalesce(p.free_shipping, FALSE),
        coalesce(p.trusted_seller, FALSE),
        sc.id,
        coalesce(img.url, p.metadata->>'image'),
        coalesce(img.urls, '[]'::jsonb),
        coalesce(p.metadata, '{}'::jsonb),
        TRUE,
        coalesce(p.updated_at, p.created_at, NOW()),
        coalesce(p.created_at, NOW()),
        coalesce(p.updated_at, NOW())
      FROM %I.products p
      LEFT JOIN LATERAL (
        SELECT
          (array_agg(i.url ORDER BY i.is_primary DESC, i.sort_order ASC, i.created_at ASC))[1] AS url,
          coalesce(jsonb_agg(i.url ORDER BY i.is_primary DESC, i.sort_order ASC, i.created_at ASC), '[]'::jsonb) AS urls
        FROM %I.product_images i
        WHERE i.product_id = p.id
      ) img ON TRUE
      LEFT JOIN %I.categories tcat ON tcat.id = p.category_id
      LEFT JOIN storefront.categories sc
        ON sc.name = btrim(coalesce(nullif(p.metadata->>'categoryLabel', ''), tcat.name, ''))
      WHERE p.company_id = $1::uuid
        AND p.status = 'active'
      ON CONFLICT (id) DO NOTHING
    $sql$, v_schema, v_schema, v_schema)
    USING v_company.id, v_company.id, v_company.display_name;

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    RAISE NOTICE 'Backfilled % product(s) from %', v_inserted, v_schema;
  END LOOP;
END;
$$;

-- 3) Promotions: copy the live banner rows as they are.
INSERT INTO storefront.promotions (
  id, title, subtitle, description, cta_label, target_url, media_url, media_key, media_type,
  theme, is_active, sort_order, starts_at, ends_at, created_at, updated_at
)
SELECT
  id, title, subtitle, description, cta_label, target_url, media_url, media_key, media_type,
  coalesce(theme, 'blue'), coalesce(is_active, TRUE), coalesce(sort_order, 0),
  starts_at, ends_at, coalesce(created_at, NOW()), coalesce(updated_at, NOW())
FROM public.storefront_promotions
ON CONFLICT (id) DO NOTHING;

COMMIT;
