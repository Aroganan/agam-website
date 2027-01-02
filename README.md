# AGAM 3D Printing Website.

This is my company website (`agam-website`).

The site includes these public pages and a separate admin workspace:

- `index.html` - home page and project showcase area
- `printing.html` - 3D printing services, order steps, model preview and estimates
- `marketplace.html` - product catalog with WhatsApp ordering
- `pcb.html` - PCB design service status and Coming Soon information
- `order.html` - 3D printing order guide and request form
- `pcb-order.html` - Coming Soon status page for PCB project requests
- `about.html` - company approach and team introduction
- `contact.html` - contact page with business email, WhatsApp and delivery details
- `admin/index.html` - separate, authenticated site content and enquiry management page

## Browser OrcaSlicer

The printing page previews STL/OBJ files and performs a real OrcaSlicer 2.5.0
slice in a single browser worker. It uses the Ender-3 V3 KE, 0.4 mm nozzle,
0.20 mm Standard profile and Orca filament presets for PLA, PETG, and ABS.
The controls apply infill, wall count, and normal/tree/no-support options; print
speed uses 100% of the profile defaults. “Lay on face” lets a customer pick
a model face and orient it on the bed before slicing. After slicing, “Show sliced
view” displays model paths in cyan and generated support paths in orange in a
separate interactive 3D preview. The model preview color setting is visual only
and does not change slicing or estimates.
Dense path previews are simplified for browser performance; if generated G-code
exceeds 24 MB, slice statistics remain available but the interactive preview is
omitted.

The model is not uploaded and GitHub Pages does no slicing work. The WASM
engine is about 15 MB and loads on the first slice; browsers can cache it for
later visits. Slicing uses CPU and memory on the visitor's device, one job at a
time, and can be cancelled. STL/OBJ uploads are limited to 96 MB and 1.5
million triangles to protect browser resources. Very large jobs may not be
suitable for older phones.

Estimated cost is calculated from OrcaSlicer's reported filament weight and
print time, plus configured setup costs. LKR amounts above 1,200 are presented
as an approximate range with a 500 LKR spread (±250 LKR); customers should
confirm the final quote with AGAM. The current rates in
`assets/js/pricing-config.js` are LKR 4,700/kg for PLA and PETG, LKR 5,000/kg
for ABS, LKR 280 per printer hour, and no separate setup fee. Update that file
when rates change. The estimator uses 100% profile speed. Actual print time
and cost may vary after production.

The site footer lists the supplied phone and WhatsApp number, email, and
island-wide delivery service area.

The public pages include canonical metadata, a sitemap, a robots file, and a
Google Search Console verification file. Submit `https://agam3dsol.com.lk/sitemap.xml`
in Search Console after the site is deployed. Run
`backend/remove-city-location-copy.sql` in Supabase to replace old location
copy stored in published site content.

The OrcaSlicer engine, derived worker bridge, and printer profiles carry
AGPL-3.0-or-later notices. Keep `assets/slicer/LICENSE-AGPL-3.0.txt`,
`assets/slicer/NOTICE.md`, and the corresponding source files when publishing.
Rebuild the worker with `bun run build:slicer-worker`. Check the G-code preview
parser with `bun run test:slicer-preview` and run the actual engine smoke tests
with `bun run test:slicer-smoke`. To refresh the engine and profiles, use
`bun run stage:slicer-assets`; this downloads the pinned single-threaded engine
and resolves the Ender-3 V3 KE profiles.

The browser also loads Three.js and the DM Sans/Manrope fonts from external
CDNs. The Three.js preview libraries are requested only after a visitor selects
a model, and the 3D viewer renders on demand rather than continuously while
idle.

## PCB service status, enquiries and admin

PCB design and fabrication are marked Coming Soon on the home page and PCB
pages. PCB request forms and links are disabled. The 3D-print order guide
continues to accept requests, and previous PCB enquiries remain visible to
admins. New public database submissions are restricted to 3D-printing requests.
Reference files should be sent separately through WhatsApp or email for now.

The home page shows up to 9 customer-project photos. Pinned photos appear
first, ordered by when they were pinned; pinning a 10th automatically unpins
the oldest pin. The admin can upload, pin, and delete photos. Only upload
customer photos you have permission to publish.

The Marketplace supports up to five store-wide categories, required for each
product. Admins manage descriptions, customer price, actual purchase cost,
Jaffna/Colombo stock location, quantity, availability, publication, discounts,
and one-to-five photos. Purchase costs are in an admin-only table and are not
exposed by the public catalogue API. Customers can search, filter and sort
listings, open full details in a centered dialog, and start an order in
WhatsApp; the site does not take online payments. Published combo offers appear
above regular Marketplace products. Combo sales deduct all component stock in a
single database transaction and retain component snapshots for sale history.

The home page also displays the six most recently published Marketplace
products. Product cards use descriptive slugs and open a live product detail
route immediately; generated `/products/<slug>.html` pages provide crawlable
product content, related products, a gallery, canonical/Open Graph metadata and
Product JSON-LD. Category links lead to generated `/categories/<slug>.html`
pages with crawlable links to every product in that category. Previously shared
UUID product URLs redirect to their canonical slug pages.

The `Publish Marketplace Pages` GitHub Actions workflow refreshes the product
and category pages, static homepage and Marketplace links, sitemap and Merchant
Center feed hourly from published Supabase products, then deploys the complete
static site to GitHub Pages. Slugs are generated from product names, with a
short ID suffix only when names would otherwise collide. The live
`product.html?slug=<slug>` route handles new products between scheduled builds
and sets a clean static canonical URL after Supabase data loads. It uses only
the public Supabase key and does not commit database content or require a
service-role key. To enable automatic publishing,
set the repository's **Settings → Pages → Build and deployment → Source** to
**GitHub Actions** once. The workflow can also be started manually from the
Actions tab. Newly added products appear in the live catalog immediately; the
generated search pages and sitemap are refreshed on the next scheduled run.
Submit
`https://agam3dsol.com.lk/google-merchant-feed.xml` as a scheduled product
source in Google Merchant Center, and submit the sitemap in Search Console.
`robots.txt` allows product and category pages while disallowing filter/sort
query variants. The sitemap contains only canonical product and category URLs.
Google controls when pages are crawled and indexed; publishing and sitemap
discovery cannot guarantee search placement.

GitHub Pages can continue serving the static HTML/CSS/JavaScript. Supabase
stores the editable text, enquiries, products and uploaded images; the browser
reads published content directly from Supabase using the public key and
database policies.

The separate `/admin/` page is intentionally not linked from the public
navigation. It uses Supabase Auth and an explicit `admin_users` allowlist;
not linking the page is not a security control, so keep the database policies
enabled.

### Supabase setup

1. Create a Supabase project and run `backend/supabase-schema.sql` in its SQL
   editor. The schema setup can be rerun safely; it recreates its policies and
   creates the content, enquiry, storage and admin allowlist tables and the
   public `site-media` image bucket.
2. Run `backend/customer-gallery-migration.sql` in the same SQL editor. This
   adds the customer photo gallery and its access policies, and enforces the
   9-photo display and pin limits. It is safe to rerun to apply gallery updates.
   If you already installed the base schema, run only this gallery migration.
3. Run `backend/marketplace-migration.sql` in the same SQL editor. It creates
   the products table and admin-only management policies for the Marketplace.
4. Run `backend/marketplace-enhancements.sql` after the marketplace migration.
   This adds the expanded product fields and five-image gallery, preserves
   existing product prices and descriptions, and backfills each current main
   image. Run it when upgrading an existing deployment too.
5. Run `backend/marketplace-sales-migration.sql` to create the admin-only sales
   ledger used by the Marketplace sales dashboard. Run it after the marketplace
   migration when upgrading an existing deployment.
6. Run `backend/inventory-migration.sql` to add inventory codes, shelf locations
   and stock quantities. Both admin sales pages need it. Stock starts at 0, so
   set the real quantities on the marketplace dashboard's Inventory page.
7. Run `backend/product-archive-migration.sql` to add safe product archiving and
   prevent archived products from being read by public catalogue queries.
8. Run `backend/marketplace-expenses-migration.sql` after the sales migration to
   enable expense tracking. Run this after `backend/marketplace-sales-migration.sql`.
9. Run `backend/marketplace-product-and-combo-migration.sql` after the sales,
   inventory and product-archive migrations. It adds admin-only purchase costs,
   the five-category limit, combo offers and atomic combo-sale stock handling,
   plus sale-name snapshots so permanent product deletion preserves history.
   Existing product costs are intentionally left blank; use the Add cost action
   in Inventory Total Cost or edit the product in Manage Products to enter each
   actual cost before using inventory valuation or recording new sales.
10. Run `backend/marketplace-billing-customers-migration.sql` after the sales
   migration. It adds admin-only customer records with generated customer IDs
   and persistent final-bill and quotation records.
11. Run `backend/pcb-coming-soon-migration.sql` to prevent new PCB enquiry
   submissions while preserving existing enquiries. This is safe to run on
   deployments using the previous policy.
12. Run `backend/remove-city-location-copy.sql` to update previously published
   service-location text to the island-wide delivery wording.
13. In Supabase Auth, disable public sign-ups and create/invite an account for
   the site administrator. Copy that user's UUID into `public.admin_users`
   using the SQL editor:
   `insert into public.admin_users (user_id) values ('YOUR-AUTH-USER-UUID');`
14. Copy the project URL and the **publishable/anon key** into
   `assets/js/supabase-config.js`. This file is public; never put a
   service-role/secret key in the website.
15. Open `/admin/` on the deployed site and sign in. Use the content keys
   marked with `data-content` or `data-content-image` in the HTML when adding
   or editing displayed content. Gallery and product image uploads are limited
   to JPEG, PNG or WebP files up to 5 MB each. Marketplace product photos are
   recommended at 1200 × 900 px (4:3) and up to five may be uploaded per product.

Permanent product deletion removes its row, purchase-cost record and stored
images. Historical sales keep their product-name snapshot and become unlinked;
combo offers that use the deleted product are unpublished. The separate Archive
control remains available when you want to hide a product without deleting it.
The Marketplace dashboard shows net profit after recorded expenses, total
expenses, inventory purchase cost, monthly sales revenue, category retail-value
charts, in-stock demanded items, customer records and saved bills/quotations.
Final bills record a sale and adjust inventory; quotations are saved without
changing stock. Products with no recorded purchase cost
are reported as unknown rather than being estimated from prior sales. New
products require an initial purchase cost, shown separately before the
customer selling price in the product form.

Products can be **archived** from the admin product list. Archived items are
hidden from the public shop and future sales selection while their rows, photos,
stock and historical sales remain intact. Use the Active/Archived filter to
restore an item; its prior published/draft state is preserved. Run the archive
migration before using this control. Static product pages are rebuilt by the
scheduled `Publish Marketplace Pages` workflow; run that workflow manually after
archiving if you need the generated files refreshed immediately.

The starter content keys for PCB copy and the PCB team section are inserted by
the schema script. Content changes are only rendered where the matching
`data-content` binding exists in a page. Keep service claims, team names and
contact information accurate. The existing logo and WhatsApp number are left
unchanged.

## Before publishing

Replace the marked team introduction with verified information. The contact
page includes the supplied business email, WhatsApp number and island-wide
delivery details. The supplied printer and project photos are optimized and
included in the shared page design.

