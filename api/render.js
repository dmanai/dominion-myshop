import fs from 'node:fs';
import path from 'node:path';

const SITE_ORIGIN = 'https://myshop.hornbillaistudio.in';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-myshop.png`;

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadTemplate() {
  const candidates = [
    path.join(process.cwd(), 'dist', 'index.html'),
    path.join(process.cwd(), 'index.html'),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        return fs.readFileSync(file, 'utf8');
      }
    } catch {
      // try next
    }
  }
  return null;
}

async function fetchPublicShop(slug) {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseKey =
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return { status: 'skip' };

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    Accept: 'application/json',
  };

  const encodedSlug = encodeURIComponent(slug.toLowerCase());
  const viewUrl = `${supabaseUrl}/rest/v1/public_shops?select=*&slug=eq.${encodedSlug}&limit=1`;
  try {
    const res = await fetch(viewUrl, { headers });
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        return { status: 'found', shop: rows[0] };
      }
    }

    // Fallback to explicit safe columns on shops table
    const tableUrl = `${supabaseUrl}/rest/v1/shops?select=id,slug,name,location,village,shop_photo,status_text,delivery_note,is_active&slug=eq.${encodedSlug}&limit=1`;
    const res2 = await fetch(tableUrl, { headers });
    if (res2.ok) {
      const rows2 = await res2.json();
      if (Array.isArray(rows2) && rows2.length > 0) {
        return { status: 'found', shop: rows2[0] };
      }
      return { status: 'not_found' };
    }
  } catch {
    // Graceful fallback if Supabase is unreachable from edge/serverless
  }
  return { status: 'skip' };
}

function injectMeta(html, meta) {
  let out = html;

  // Replace <title>
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);

  // Strip any existing canonical, robots, description, og:*, twitter:*, json-ld tags we manage
  out = out.replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
  out = out.replace(/<meta\s+name="robots"[^>]*>\s*/gi, '');
  out = out.replace(/<meta\s+name="description"[^>]*>\s*/gi, '');
  out = out.replace(/<meta\s+property="og:[^"]+"[^>]*>\s*/gi, '');
  out = out.replace(/<meta\s+name="twitter:[^"]+"[^>]*>\s*/gi, '');
  out = out.replace(/<script\s+type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '');

  const headTags = [
    `<meta name="robots" content="${escapeHtml(meta.robots)}" />`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}" />`,
    `<meta property="og:site_name" content="MyShop — Hornbill AI Studio" />`,
    `<meta property="og:type" content="${escapeHtml(meta.ogType || 'website')}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonical)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
    meta.jsonLd
      ? `<script type="application/ld+json">${JSON.stringify(meta.jsonLd)}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  return out.replace(/<\/head>/i, `    ${headTags}\n  </head>`);
}

export default async function handler(req, res) {
  const template = loadTemplate();
  if (!template) {
    res.status(500).send('Application template not found.');
    return;
  }

  const rawPath = (req.url || '/').split('?')[0] || '/';
  const cleanPath = rawPath.replace(/\/+$/, '') || '/';
  const allowIndexing = process.env.VITE_ALLOW_INDEXING === 'true';
  const defaultRobots = allowIndexing ? 'index, follow' : 'noindex, nofollow';

  let statusCode = 200;
  let meta = {
    title: 'MyShop — Hornbill AI Studio · Nagaland',
    description:
      'Simple, trusted WhatsApp-first mini shops for Nagaland small businesses. Browse freely and order directly on WhatsApp — zero app download, zero commission.',
    canonical: `${SITE_ORIGIN}${cleanPath === '/' ? '/' : cleanPath}`,
    image: DEFAULT_OG_IMAGE,
    robots: defaultRobots,
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'MyShop — Hornbill AI Studio',
      url: SITE_ORIGIN,
      description: 'WhatsApp-first mini shops for Nagaland small businesses.',
    },
  };

  if (cleanPath === '/') {
    // Homepage metadata already set
  } else if (cleanPath === '/join') {
    meta.title = 'Create Your Shop in 1 Minute — MyShop';
    meta.description = 'Open a simple WhatsApp-first mini shop for your Nagaland business.';
  } else if (cleanPath === '/terms') {
    meta.title = 'Terms & Guidelines — MyShop';
    meta.description = 'Community rules and seller guidelines for MyShop by Hornbill AI Studio.';
  } else if (cleanPath === '/track') {
    meta.title = 'Track Your Order — MyShop';
    meta.description = 'Track your MyShop order securely using your Order Code and full phone number.';
    meta.robots = 'noindex, nofollow';
  } else {
    const adminMatch = cleanPath.match(/^\/shop\/([^/]+)\/admin$/i);
    const shopMatch = cleanPath.match(/^\/shop\/([^/]+)$/i);

    if (adminMatch) {
      const slug = decodeURIComponent(adminMatch[1]).toLowerCase();
      meta.title = `Admin — ${slug} | MyShop`;
      meta.description = 'Seller admin panel for MyShop.';
      meta.canonical = `${SITE_ORIGIN}/shop/${slug}/admin`;
      meta.robots = 'noindex, nofollow';
    } else if (shopMatch) {
      const slug = decodeURIComponent(shopMatch[1]).toLowerCase();
      meta.canonical = `${SITE_ORIGIN}/shop/${slug}`;
      const lookup = await fetchPublicShop(slug);

      if (lookup.status === 'not_found') {
        statusCode = 404;
        meta.title = 'Shop Not Available — MyShop';
        meta.description = 'This shop link is not active right now. Explore our live demo shop.';
        meta.robots = 'noindex, nofollow';
        meta.jsonLd = null;
      } else if (lookup.status === 'found') {
        const shop = lookup.shop;
        const shopName = shop.shop_name || shop.name || slug;
        const town = shop.location || shop.village || 'Nagaland';
        const tagline =
          shop.status_text ||
          shop.delivery_note ||
          `Order directly on WhatsApp from ${shopName} in ${town}.`;
        const coverImage =
          typeof shop.shop_photo === 'string' && shop.shop_photo.startsWith('http')
            ? shop.shop_photo
            : DEFAULT_OG_IMAGE;

        meta.title = `${shopName} — ${town} | MyShop`;
        meta.description = tagline;
        meta.image = coverImage;
        meta.ogType = 'website';
        meta.jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'Store',
          name: shopName,
          description: tagline,
          url: `${SITE_ORIGIN}/shop/${slug}`,
          image: coverImage,
          address: {
            '@type': 'PostalAddress',
            addressLocality: town,
            addressRegion: 'Nagaland',
            addressCountry: 'IN',
          },
        };
      } else {
        // Supabase env unset or temporarily unreachable; serve generic shop shell
        meta.title = `${slug} — MyShop`;
        meta.description = `Order directly on WhatsApp from ${slug} on MyShop.`;
      }
    } else {
      // Unknown route -> real HTTP 404
      statusCode = 404;
      meta.title = 'Page Not Found — MyShop';
      meta.description = 'This page does not exist on MyShop.';
      meta.robots = 'noindex, nofollow';
      meta.jsonLd = null;
    }
  }

  const html = injectMeta(template, meta);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.status(statusCode).send(html);
}
