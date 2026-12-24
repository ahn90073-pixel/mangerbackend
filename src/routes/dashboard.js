import { Hono } from 'hono';
import { createDb } from '../lib/db.js';
import { jsonResponse, ok } from '../lib/response.js';
import { superAdminGuard } from '../middleware/adminAuth.js';

const dashboard = new Hono();

// GET /api/admin/dashboard — admin platform status. The marketplace metrics
// (vendors, tenant orders, commissions) are gone with the merchant model; this
// reports what the admin back office still owns.
dashboard.get('/', ...superAdminGuard, async (c) => {
  const db = createDb(c.env);
  const [promotions] = await db.query(
    'SELECT count(*)::int AS total, count(*) FILTER (WHERE is_active)::int AS active FROM public.storefront_promotions',
    [],
  );
  const [admins] = await db.query(
    'SELECT count(*)::int AS total FROM public.admin_users WHERE is_active',
    [],
  );
  return jsonResponse(ok({
    service: 'mange-admin-backend',
    promotions: { total: promotions?.total || 0, active: promotions?.active || 0 },
    activeAdmins: admins?.total || 0,
  }));
});

export default dashboard;
