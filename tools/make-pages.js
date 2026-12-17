#!/usr/bin/env node
/* =====================================================================
   K Cribs: static page builder.

   The home page (index.html) draws its apartments, areas and services with
   JavaScript. Search engines mostly cope with that; AI assistants (ChatGPT,
   Claude, Perplexity) mostly do not: they read the raw HTML and see nothing.
   This script copies the same information into plain HTML so they can read it.

   It reads sections 1 to 5 of the script in index.html (CONFIG, AREAS, UNITS,
   SERVICES, PRICING) and writes:
     apartments/<name>.html   one page per apartment (sample listings are skipped)
     <area>.html              one page per live area (zamalek.html, dokki.html)
     faq.html                 guest questions
     owners.html, terms.html, privacy.html   plain text pages (their wording is in this file)
     pages.css                the home page's styles plus a few rules for these pages
     sitemap.xml, robots.txt, llms.txt
   and it pre-fills index.html itself (between <!--static:...--> markers) with
   the same content the script draws, plus meta tags and structured data.

   Run it again after any change to apartments, rates, areas or services:
     node tools/make-pages.js . https://kcribs.com
   First argument: the site folder. Second: the live address, no trailing slash.
   ===================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SITE = path.resolve(process.argv[2] || '.');
const BASE = (process.argv[3] || 'https://kcribs.com').replace(/\/+$/, '');
const BRAND = 'K Cribs';
const TODAY = new Date().toISOString().slice(0, 10);

/* Area copy that is not in index.html. Plain geography only. */
const AREA_NOTES = {
  zamalek: [
    'Zamalek is the northern part of Gezira Island in the Nile, in central Cairo. It is a residential district of old trees, embassies, galleries, cafes and restaurants, and bridges connect it to downtown Cairo and to the west bank.',
    'Downtown and the Egyptian Museum in Tahrir are a short drive across the river. The Giza pyramids and the Grand Egyptian Museum are on the western edge of the city. We can arrange a car, an airport transfer or a private tour.'
  ],
  dokki: [
    'Dokki is on the west bank of the Nile, across the river from Zamalek and Gezira Island and a short drive from downtown Cairo.',
    'The Giza pyramids and the Grand Egyptian Museum are further west on the same side of the river. We can arrange a car, an airport transfer or a private tour.'
  ]
};

/* ------------------------------------------------------------------ data */
const indexPath = path.join(SITE, 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
const d0 = index.indexOf('var CONFIG = {');
const d1 = index.indexOf('/* ============================ helpers');
if (d0 < 0 || d1 < 0) throw new Error('Could not find the settings block in index.html');
const data = vm.runInNewContext(index.slice(d0, d1) + '\n;({CONFIG:CONFIG,AREAS:AREAS,UNITS:UNITS,SERVICES:SERVICES,PRICING:PRICING});', {}, { timeout: 2000 });
const { CONFIG, AREAS, UNITS, SERVICES, PRICING } = data;

/* ------------------------------------------------------------------ helpers (same rules as the page script) */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + Number(n).toLocaleString('en-US');
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const joinNames = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const word = n => WORDS[n] || String(n);
const PROPER = /^(Nile|Wi-?Fi|Egyptian|Zamalek|Dokki|Cairo|Smart TV|Nespresso|Turkish|L-shaped)\b/;
const lower = s => PROPER.test(String(s)) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1);
const cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const bedLabel = u => u.bedrooms === 0 ? 'Studio' : word(u.bedrooms) + (u.bedrooms === 1 ? ' bedroom' : ' bedrooms');
const bathLabel = u => u.baths ? word(u.baths) + (u.baths === 1 ? ' bathroom' : ' bathrooms') : '';
const unitById = id => UNITS.find(u => u.id === id) || null;
const areaById = id => AREAS.find(a => a.id === id) || null;
const areaName = id => (areaById(id) || { name: 'Cairo' }).name;
const roundRate = v => Math.round(v / PRICING.roundTo) * PRICING.roundTo;
const fromRate = u => roundRate(u.rate * PRICING.seasons.reduce((m, s) => Math.min(m, s.x), 1));
const allServices = () => SERVICES.flatMap(g => g.items);
const servicePrice = s => s.price == null ? 'Price on request' : money(s.price) + ' per ' + s.per;
const slugOf = u => u.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const clock = t => {                       // 'After 4 pm' -> '16:00', 'Before 12 noon' -> '12:00'
  const m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm|noon)/i.exec(t || ''); if (!m) return '';
  let h = Number(m[1]); const ap = m[3].toLowerCase();
  if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  return String(h).padStart(2, '0') + ':' + (m[2] || '00');
};

const live = AREAS.filter(a => a.live);
const soon = AREAS.filter(a => !a.live);
const units = UNITS.filter(u => !u.sample && areaById(u.area) && areaById(u.area).live);
const aptFile = u => 'apartments/' + slugOf(u) + '.html';
const areaFile = a => a.id + '.html';
const wa = CONFIG.whatsapp.replace(/\D/g, '');
const waShown = CONFIG.whatsappDisplay || '+' + wa;
const waLink = text => 'https://wa.me/' + wa + (text ? '?text=' + encodeURIComponent(text) : '');
const insta = CONFIG.instagram ? 'https://www.instagram.com/' + CONFIG.instagram + '/' : '';
const statement = (CONFIG.since ? 'Hosting in Cairo since ' + CONFIG.since + '. ' : '') + 'Rated ' + CONFIG.rating + ' out of 5 across more than ' + CONFIG.reviewCount + ' Airbnb reviews.' + (CONFIG.superhost ? ' Superhost.' : '');
const minFrom = Math.min(...units.map(fromRate));
const bedRange = us => { const b = us.map(u => u.bedrooms); return [Math.min(...b), Math.max(...b)]; };
const sleepRange = us => { const s = us.map(u => u.sleeps); return [Math.min(...s), Math.max(...s)]; };
const essentials = joinNames(CONFIG.essentials.map(lower));
const priceLine = u => u.rate == null ? 'Rate on request' : 'from <b>' + money(fromRate(u)) + '</b> a night';
const sizeDesc = u => u.includes && u.includes.length
  ? joinNames(u.includes.map(id => unitById(id).name)) + ' booked together: ' + lower(bedLabel(u)) + ' in ' + areaName(u.area) + ', Cairo'
  : (u.bedrooms === 0 ? 'a studio' : 'a ' + lower(word(u.bedrooms)) + '-bedroom apartment') + ' in ' + areaName(u.area) + ', Cairo';
const summary = u => u.name + ' is ' + sizeDesc(u) + ', hosted by ' + BRAND + '. It sleeps up to ' + u.sleeps + ' guests' +
  (u.beds ? ', with ' + lower(u.beds) : '') + (u.baths ? (u.beds ? ' and ' : ', with ') + lower(bathLabel(u)) : '') + '.' +
  (u.rate != null ? ' Rates start from ' + money(fromRate(u)) + ' a night' + (CONFIG.seasonalRates ? ' and vary by season.' : '.') : '');

/* ------------------------------------------------------------------ shared pieces */
const abs = rel => BASE + '/' + rel.replace(/^\/+/, '');
const ld = obj => '<script type="application/ld+json">' + JSON.stringify(obj).replace(/</g, '\\u003c') + '</script>';
const businessId = BASE + '/#business';

function cardHTML(u, root) {
  const href = root + aptFile(u);
  return '<article class="card">\n' +
    '<a class="card-photo" href="' + esc(href) + '" aria-label="View ' + esc(u.name) + '"><img src="' + esc(root + (u.cover || u.photos[0])) + '" alt="' + esc(u.name + ', ' + lower(bedLabel(u)) + ' apartment in ' + areaName(u.area) + ', Cairo') + '" loading="lazy"></a>\n' +
    '<div class="card-body">\n' +
    '<h3 class="apt-name"><a href="' + esc(href) + '">' + esc(u.name) + '</a></h3>\n' +
    '<p class="meta">' + esc(areaName(u.area)) + ', ' + esc(lower(bedLabel(u))) + ', sleeps ' + u.sleeps + '</p>\n' +
    '<p class="blurb">' + esc(u.blurb) + '</p>\n' +
    '<div class="card-foot"><p class="price">' + priceLine(u) + '</p> ' +
    '<a class="btn btn-line btn-small" href="' + esc(href) + '">View apartment</a></div>\n' +
    '</div></article>';
}
const pairs = list => '<ul class="pairs">\n' + list.map(p => '<li><span>' + esc(p[0]) + '</span> <span>' + esc(p[1]) + '</span></li>').join('\n') + '\n</ul>';
const svcLi = s => '<li class="svc"><span class="svc-name">' + esc(s.name) + '</span>\n<span class="svc-desc">' + esc(s.desc) + '</span>\n<span class="svc-price">' + esc(servicePrice(s)) + '</span></li>';

/* Plain text pages linked from every footer: file, link text. */
const MORE_PAGES = [['owners.html', 'For owners'], ['terms.html', 'Terms'], ['privacy.html', 'Privacy']];

function pageShell(o) {
  // o: root, file, title, desc, image, cta {href,label}, body, jsonld[]
  const r = o.root;
  const nav = live.map(a => '<a href="' + r + areaFile(a) + '">' + esc(a.name) + '</a>').join('') + '<a href="' + r + 'faq.html">Questions</a>';
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + esc(o.title) + '</title>\n' +
    '<meta name="description" content="' + esc(o.desc) + '">\n' +
    '<link rel="canonical" href="' + esc(abs(o.file)) + '">\n' +
    '<meta property="og:type" content="website">\n<meta property="og:site_name" content="' + BRAND + '">\n' +
    '<meta property="og:title" content="' + esc(o.title) + '">\n<meta property="og:description" content="' + esc(o.desc) + '">\n' +
    '<meta property="og:url" content="' + esc(abs(o.file)) + '">\n<meta property="og:image" content="' + esc(abs(o.image)) + '">\n' +
    '<meta name="twitter:card" content="summary_large_image">\n' +
    '<link rel="icon" href="' + r + 'media/favicon.png">\n' +
    '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n' +
    '<link href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,400..600;1,6..96,400..600&family=Jost:wght@300..600&display=swap" rel="stylesheet">\n' +
    '<link rel="stylesheet" href="' + r + 'pages.css">\n' +
    (o.jsonld || []).map(ld).join('\n') + '\n</head>\n<body>\n\n' +
    '<header class="site-head">\n  <div class="wrap">\n' +
    '    <a class="brand" href="' + r + 'index.html" aria-label="' + BRAND + ', home">\n' +
    '      <img class="brand-k" src="' + r + 'media/logo-k.png" alt="" width="257" height="272">\n' +
    '      <img class="brand-cribs" src="' + r + 'media/logo-cribs.png" alt="" width="447" height="75">\n    </a>\n' +
    '    <nav class="page-nav" aria-label="Site"><a href="' + r + 'index.html#apartments">Apartments</a>' + nav + '</nav>\n' +
    '    <a class="btn btn-primary" href="' + esc(o.cta.href) + '">' + esc(o.cta.label) + '</a>\n  </div>\n</header>\n\n' +
    '<main>\n' + o.body + '\n</main>\n\n' +
    '<footer class="site-foot">\n' +
    '  <nav class="foot-links" aria-label="More pages"><a href="' + r + 'index.html">All apartments in Cairo</a>' +
    live.map(a => '<a href="' + r + areaFile(a) + '">Apartments in ' + esc(a.name) + '</a>').join('') +
    '<a href="' + r + 'faq.html">Questions</a>' + MORE_PAGES.map(m => '<a href="' + r + m[0] + '">' + esc(m[1]) + '</a>').join('') + '<a href="' + esc(waLink()) + '" rel="noopener">WhatsApp ' + esc(waShown) + '</a>' +
    (CONFIG.email ? '<a href="mailto:' + esc(CONFIG.email) + '">' + esc(CONFIG.email) + '</a>' : '') + '</nav>\n' +
    '  <div class="wrap">\n    <img class="foot-logo" src="' + r + 'media/logo-full.png" alt="' + BRAND + '" width="494" height="453">\n' +
    '    <p class="foot-text"><span>Design-led apartments in Cairo, Egypt' + (CONFIG.since ? ', since ' + CONFIG.since : '') + '.</span><span>&copy; ' + BRAND + '</span></p>\n  </div>\n</footer>\n\n</body>\n</html>\n';
}
const crumbs = (root, trail) => '<p class="crumbs"><a href="' + root + 'index.html">' + BRAND + '</a>' + trail.map(t => ' / ' + (t[1] ? '<a href="' + esc(t[1]) + '">' + esc(t[0]) + '</a>' : esc(t[0]))).join('') + '</p>';
const crumbLd = trail => ({ '@type': 'BreadcrumbList', itemListElement: [[BRAND, BASE + '/']].concat(trail).map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t[0], item: t[1] })) });
const postal = areaId => ({ '@type': 'PostalAddress', addressLocality: areaName(areaId), addressRegion: 'Cairo', addressCountry: 'EG' });

/* ------------------------------------------------------------------ apartment pages */
function apartmentPage(u) {
  const root = '../', file = aptFile(u), area = areaById(u.area), pol = CONFIG.policies;
  const title = u.name + ' | ' + (u.includes && u.includes.length ? 'Group apartment for up to ' + u.sleeps + ', ' + area.name + ', Cairo' : (u.bedrooms === 0 ? 'Studio' : u.bedrooms + '-bedroom apartment') + ' in ' + area.name + ', Cairo') + ' | ' + BRAND;
  const desc = u.blurb + ' ' + bedLabel(u) + ', sleeps ' + u.sleeps + ', in ' + area.name + ', Cairo.' + (u.rate != null ? ' From ' + money(fromRate(u)) + ' a night.' : '') + ' Book direct with ' + BRAND + '.';
  const alt = i => u.name + ', ' + lower(bedLabel(u)) + ' apartment in ' + area.name + ', Cairo: photo ' + (i + 1);
  const facts = ['Sleeps ' + u.sleeps, bedLabel(u)]; if (u.beds) facts.push(u.beds); if (u.baths) facts.push(bathLabel(u));
  const grp = u.partOf ? unitById(u.partOf) : null;
  const onReq = CONFIG.onRequest.map(id => allServices().find(s => s.id === id)).filter(Boolean);
  const good = [];
  if (pol.checkIn) good.push(['Check in', pol.checkIn]);
  if (pol.checkOut) good.push(['Check out', pol.checkOut]);
  if (CONFIG.seasonalRates && u.rate != null) good.push(['Price', 'Varies by season. Confirmed before you pay.']);
  if (pol.cancellation) good.push(['Cancellation', pol.cancellation]);
  if (pol.rules.length) good.push(['House rules', pol.rules.join('. ') + '.']);
  const amen = (CONFIG.essentials.length ? [['Essentials', CONFIG.essentials]] : []).concat(u.amenities || []);
  const bookHref = root + 'index.html#' + u.id;
  const shown = u.photos.slice(1, 13);

  let main = '<p class="summary">' + esc(summary(u)) + '</p>\n<p>' + esc(u.desc || u.blurb) + '</p>\n';
  if (u.features.length) main += '<ul class="features">\n' + u.features.map(f => '<li>' + esc(f) + '</li>').join('\n') + '\n</ul>\n';
  if (grp) {
    const others = (grp.includes || []).filter(id => id !== u.id).map(id => unitById(id)).filter(Boolean);
    main += '<p class="notice">Next door to ' + others.map(o => '<a href="' + root + aptFile(o) + '">' + esc(o.name) + '</a>').join(' and ') + ', behind the same main door. Travelling as a bigger group? <a href="' + root + aptFile(grp) + '">Book both together</a>, for up to ' + grp.sleeps + ' guests.</p>\n';
  }
  if (u.includes && u.includes.length) main += '<section class="apt-sec"><h2>The two apartments</h2>\n<ul class="unit-links">\n' + u.includes.map(id => { const o = unitById(id); return o ? '<li><span>' + esc(o.name) + '<small>' + esc(bedLabel(o)) + ', sleeps ' + o.sleeps + '</small></span> <a class="btn btn-line btn-small" href="' + root + aptFile(o) + '">View</a></li>' : ''; }).join('\n') + '\n</ul></section>\n';
  if (u.sleeping && u.sleeping.length) main += '<section class="apt-sec"><h2>Where you sleep</h2>\n' + pairs(u.sleeping) + '</section>\n';
  if (amen.length) main += '<section class="apt-sec"><h2>What is inside</h2>\n<div class="amen">\n' + amen.map(g => '<div><p class="amen-g">' + esc(g[0]) + '</p>\n<ul>' + g[1].map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>').join('\n') + '\n</div></section>\n';
  if (onReq.length) main += '<section class="apt-sec"><h2>Available on request</h2>\n<p class="fine">Arranged by us and charged separately.</p>\n<ul class="svc-list">\n' + onReq.map(svcLi).join('\n') + '\n</ul></section>\n';
  if (good.length) main += '<section class="apt-sec"><h2>Good to know</h2>\n' + pairs(good) + '</section>\n';
  main += '<section class="apt-sec"><h2>' + esc(area.name) + '</h2>\n<p>' + esc(area.desc) + '</p>\n<p><a href="' + root + areaFile(area) + '">All ' + BRAND + ' apartments in ' + esc(area.name) + '</a></p></section>\n';

  const body =
    '<section class="page-top"><div class="wrap">\n' + crumbs(root, [[area.name, root + areaFile(area)], [u.name]]) + '\n' +
    '<h1 class="apt-name">' + esc(u.name) + '</h1>\n<p class="lede">' + esc(u.blurb) + '</p>\n' +
    '<ul class="facts">' + facts.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul>\n</div></section>\n' +
    (u.photos[0] ? '<div class="wrap"><figure class="lead-photo"><img src="' + esc(root + u.photos[0]) + '" alt="' + esc(alt(0)) + '"></figure></div>\n' : '') +
    '<section class="band"><div class="wrap split">\n<div class="main-col">\n' + main + '</div>\n' +
    '<aside class="book-card" aria-label="Book this apartment">\n<p class="price">' + priceLine(u) + '</p>\n' +
    '<p class="fine">' + (CONFIG.seasonalRates ? 'Rates vary by season. ' : '') + 'We confirm the final price on WhatsApp before you pay.</p>\n' +
    '<a class="btn btn-primary" href="' + bookHref + '">Request to book</a>\n' +
    '<a class="btn btn-line" href="' + esc(waLink('Hello ' + BRAND + ', I would like to ask about ' + u.name + '.')) + '" rel="noopener">Ask on WhatsApp</a>\n' +
    '<p class="fine">Nothing is charged when you send a request. WhatsApp ' + esc(waShown) + '.</p>\n</aside>\n</div></section>\n' +
    (shown.length ? '<section class="band rule"><div class="wrap">\n<div class="band-head"><h2>Photos</h2></div>\n<div class="photo-grid">\n' +
      shown.map((p, i) => '<img src="' + esc(root + p) + '" alt="' + esc(alt(i + 1)) + '" loading="lazy">').join('\n') + '\n</div>\n' +
      '<div class="after-grid"><a class="btn btn-line" href="' + bookHref + '">See all ' + u.photos.length + ' photos</a> <a class="btn btn-primary" href="' + bookHref + '">Request to book</a></div>\n</div></section>' : '');

  const rental = {
    '@type': 'VacationRental', '@id': abs(file) + '#rental', additionalType: 'Apartment', identifier: u.id,
    name: u.name, description: summary(u) + ' ' + (u.desc || u.blurb), url: abs(file),
    image: u.photos.slice(0, 8).map(abs), address: postal(u.area),
    brand: { '@type': 'Brand', name: BRAND }, parentOrganization: { '@id': businessId },
    telephone: '+' + wa, petsAllowed: !/no pets/i.test(pol.rules.join(' ')),
    containsPlace: {
      '@type': 'Accommodation', additionalType: 'EntirePlace', numberOfBedrooms: u.bedrooms,
      occupancy: { '@type': 'QuantitativeValue', value: u.sleeps },
      amenityFeature: amen.flatMap(g => g[1]).slice(0, 30).map(n => ({ '@type': 'LocationFeatureSpecification', name: n, value: true }))
    }
  };
  if (CONFIG.email) rental.email = CONFIG.email;
  if (u.baths) rental.containsPlace.numberOfBathroomsTotal = u.baths;
  if (clock(pol.checkIn)) rental.checkinTime = clock(pol.checkIn);
  if (clock(pol.checkOut)) rental.checkoutTime = clock(pol.checkOut);
  if (u.rate != null) rental.priceRange = 'From ' + money(fromRate(u)) + ' per night';

  return pageShell({ root, file, title, desc, image: u.photos[0] || 'media/hero.jpg', cta: { href: bookHref, label: 'Request to book' }, body,
    jsonld: [{ '@context': 'https://schema.org', '@graph': [rental, crumbLd([[area.name, abs(areaFile(area))], [u.name, abs(file)]])] }] });
}

/* ------------------------------------------------------------------ area pages */
function areaPage(a) {
  const root = '', file = areaFile(a), us = units.filter(u => u.area === a.id);
  if (!us.length) return null;
  const [b0, b1] = bedRange(us), [s0, s1] = sleepRange(us), from = Math.min(...us.map(fromRate));
  const title = 'Vacation rental apartments in ' + a.name + ', Cairo | ' + BRAND;
  const desc = 'Design-led vacation rental apartments in ' + a.name + ', Cairo. Entire private apartments' + (us.length > 1 ? ', ' + lower(word(b0)) + ' to ' + lower(word(b1)) + ' bedrooms' : '') + ', from ' + money(from) + ' a night. Book direct with ' + BRAND + '.';
  const intro = us.length === 1
    ? 'In ' + a.name + ', ' + BRAND + ' hosts ' + us[0].name + ': ' + lower(bedLabel(us[0])) + ', sleeping up to ' + us[0].sleeps + ' guests. It is an entire private apartment with ' + essentials + '. Rates start from ' + money(from) + ' a night' + (CONFIG.seasonalRates ? ' and vary by season.' : '.')
    : BRAND + ' apartments in ' + a.name + ' have ' + lower(word(b0)) + ' to ' + lower(word(b1)) + ' bedrooms and sleep ' + s0 + ' to ' + s1 + ' guests. Every stay is an entire private apartment with ' + essentials + '. Rates start from ' + money(from) + ' a night' + (CONFIG.seasonalRates ? ' and vary by season.' : '.');
  const pick = (label, list, text) => list.length ? '<li><b>' + label + '.</b> ' + list.map(u => '<a href="' + aptFile(u) + '">' + esc(u.name) + '</a> (' + esc(text(u)) + ')').join(', ') + '.</li>' : '';
  const nileFeat = u => u.features.find(f => /nile/i.test(f));
  const gameFeat = u => u.features.find(f => /pool table|air hockey/i.test(f));
  const picks = us.length > 1 ? [
    pick('On the Nile, or with a view of it', us.filter(nileFeat), u => lower(nileFeat(u))),
    pick('For a group', us.filter(u => u.sleeps >= 8).sort((x, y) => y.sleeps - x.sleeps), u => 'sleeps ' + u.sleeps),
    pick('For one or two guests', us.filter(u => u.bedrooms <= 1), u => lower(bedLabel(u)) + ', sleeps ' + u.sleeps),
    pick('With a games table', us.filter(gameFeat), u => lower(gameFeat(u)))
  ].filter(Boolean) : [];
  const notes = AREA_NOTES[a.id] || [];

  const body =
    '<section class="page-top"><div class="wrap">\n' + crumbs(root, [[a.name]]) + '\n' +
    '<h1>Stay in ' + esc(a.name) + '.</h1>\n<p class="lede">Design-led vacation rental apartments in ' + esc(a.name) + ', Cairo. Book direct with the people who run them.</p>\n</div></section>\n' +
    '<section class="band rule"><div class="wrap">\n<div class="band-head"><h2>The apartments</h2>\n<p>' + esc(a.desc) + '</p>\n<p>' + esc(intro) + '</p></div>\n' +
    '<div class="grid">\n' + us.map(u => cardHTML(u, root)).join('\n') + '\n</div>\n</div></section>\n' +
    '<section class="band rule"><div class="wrap">\n<div class="band-head"><h2>At a glance</h2></div>\n<div class="glance-wrap"><table class="glance">\n' +
    '<thead><tr><th scope="col">Apartment</th><th scope="col">Bedrooms</th><th scope="col">Sleeps</th><th scope="col">Beds</th><th scope="col">Bathrooms</th><th scope="col">From, per night</th></tr></thead>\n<tbody>\n' +
    us.map(u => '<tr><th scope="row"><a href="' + aptFile(u) + '">' + esc(u.name) + '</a></th><td class="num">' + u.bedrooms + '</td><td class="num">' + u.sleeps + '</td><td>' + esc(u.beds || '') + '</td><td class="num">' + (u.baths || '') + '</td><td class="num">' + (u.rate != null ? money(fromRate(u)) : 'On request') + '</td></tr>').join('\n') +
    '\n</tbody></table></div>\n' +
    (picks.length ? '<div class="band-head" style="margin-top:44px"><h2>Find the right one</h2></div>\n<ul class="plain-list">\n' + picks.join('\n') + '\n</ul>\n' : '') +
    '</div></section>\n' +
    '<section class="band rule"><div class="wrap">\n<div class="band-head"><h2>About ' + esc(a.name) + '</h2></div>\n<div class="prose">\n' +
    notes.map(n => '<p>' + esc(n) + '</p>').join('\n') + '\n' +
    '<p>Check-in is ' + esc(lower(CONFIG.policies.checkIn)) + ' and check-out is ' + esc(lower(CONFIG.policies.checkOut)) + '. ' + esc(statement) + '</p>\n' +
    '<p><a href="faq.html">How booking works and other questions</a>' + live.filter(o => o.id !== a.id).map(o => ' &middot; <a href="' + areaFile(o) + '">Apartments in ' + esc(o.name) + '</a>').join('') + '</p>\n' +
    '</div>\n<div class="after-grid"><a class="btn btn-primary" href="index.html#apartments">Check prices for your dates</a> <a class="btn btn-line" href="' + esc(waLink('Hello ' + BRAND + ', I would like to ask about an apartment in ' + a.name + '.')) + '" rel="noopener">Ask on WhatsApp</a></div>\n</div></section>';

  return pageShell({ root, file, title, desc, image: us[0].photos[0] || 'media/hero.jpg', cta: { href: 'index.html#apartments', label: 'Book a stay' }, body,
    jsonld: [{ '@context': 'https://schema.org', '@graph': [
      { '@type': 'CollectionPage', '@id': abs(file), url: abs(file), name: title, description: desc, about: { '@id': businessId } },
      { '@type': 'ItemList', name: BRAND + ' apartments in ' + a.name + ', Cairo', itemListElement: us.map((u, i) => ({ '@type': 'ListItem', position: i + 1, name: u.name, url: abs(aptFile(u)) })) },
      crumbLd([[a.name, abs(file)]])
    ] }] });
}

/* ------------------------------------------------------------------ questions */
function faqItems() {
  const [b0, b1] = bedRange(units), [s0, s1] = sleepRange(units), pol = CONFIG.policies;
  const priced = CONFIG.onRequest.map(id => allServices().find(s => s.id === id)).filter(s => s && s.price != null);
  const group = units.find(u => u.includes && u.includes.length);
  const kitchens = units.every(u => (u.amenities || []).some(g => /^kitchen/i.test(g[0])));
  const q = [];
  q.push(['What is ' + BRAND + '?', [BRAND + ' is a design-led apartment brand in Cairo, Egypt' + (CONFIG.since ? ', hosting guests since ' + CONFIG.since : '') + '. Every stay is an entire private apartment, booked direct with the people who run it.']]);
  q.push(['Where are the apartments?', live.map(a => a.name + '. ' + a.desc).concat(soon.length ? [joinNames(soon.map(a => a.name)) + (soon.length > 1 ? ' are' : ' is') + ' coming soon.'] : [])]);
  q.push(['How big are the apartments?', ['From ' + lower(word(b0)) + ' to ' + lower(word(b1)) + ' bedrooms, sleeping ' + s0 + ' to ' + s1 + ' guests. Each apartment page lists the beds, the bathrooms and what is inside.']]);
  q.push(['How much does a stay cost?', ['Rates start from ' + money(minFrom) + ' a night and depend on the apartment' + (CONFIG.seasonalRates ? ' and the season' : '') + '. Add your dates on the site to see the price for the whole stay. We confirm the final price on WhatsApp before you pay.']]);
  q.push(['How do I book?', ['Send a request from the site with your apartment, your dates and any extras. We check the calendar and reply on WhatsApp with the final price. ' + (CONFIG.cardPayments ? 'You then get a secure payment link, and paying by card confirms the booking.' : 'Our reply tells you how to pay, and once the booking is confirmed, check-in details follow.') + ' Nothing is charged when you send a request.']]);
  q.push(['What time are check-in and check-out?', ['Check-in is ' + lower(pol.checkIn) + ' and check-out is ' + lower(pol.checkOut) + '.']]);
  /* Guest policies set by the owner (Dec 2026). Edit the wording here, then run this script again. */
  q.push(['Can I check in early?', ['Early check-in depends on availability and comes with an extra fee. Ask us before you arrive and we will tell you if it is possible.']]);
  q.push(['Is there self check-in?', ['Yes. Self check-in is available. We send the check-in details before you arrive.']]);
  q.push(['Can I leave my luggage?', ['Yes. You can leave your luggage at any time, for your convenience.']]);
  q.push(['Are visitors allowed?', ['No. Visitors are not allowed in the apartments.']]);
  q.push(['What is in every apartment?', [cap(essentials) + (kitchens ? ', and a kitchen' : '') + '. Each apartment page lists everything inside, room by room.']]);
  if (pol.rules.length) q.push(['What are the house rules?', [pol.rules.join('. ') + '.']]);
  q.push(['Can you arrange airport transfers and tours?', ['Yes.' + (priced.length ? ' ' + priced.map(s => s.name + ': ' + servicePrice(s) + '.').join(' ') : '') + ' Everything we arrange is listed on the site under ' + joinNames(SERVICES.map(g => lower(g.group))) + ', and anything you add goes into your booking request.']]);
  if (group) q.push(['Can a large group stay together?', ['Yes. ' + joinNames(group.includes.map(id => unitById(id).name)) + ' sit behind one main door and can be booked together as ' + group.name + ', for up to ' + group.sleeps + ' guests.']]);
  q.push(['Do you take long stays?', ['Yes. Ask us on WhatsApp about a long stay or a group booking.']]);
  q.push(['Is ' + BRAND + ' on Airbnb?', ['Yes. ' + BRAND + ' is rated ' + CONFIG.rating + ' out of 5 across more than ' + CONFIG.reviewCount + ' Airbnb reviews' + (CONFIG.superhost ? ' and is a Superhost.' : '.')]]);
  q.push(['How do I reach ' + BRAND + '?', ['WhatsApp ' + waShown + (CONFIG.email ? ', email ' + CONFIG.email : '') + (CONFIG.instagram ? ', Instagram @' + CONFIG.instagram : '') + '.']]);
  return q;
}
function faqPage() {
  const root = '', file = 'faq.html', q = faqItems();
  const title = 'Questions | ' + BRAND + ' Cairo apartments';
  const desc = 'Short answers about staying with ' + BRAND + ' in Cairo: where the apartments are, what they cost, how booking works, check-in times and extras.';
  const body =
    '<section class="page-top"><div class="wrap">\n' + crumbs(root, [['Questions']]) + '\n<h1>Questions</h1>\n<p class="lede">Short answers about staying with ' + BRAND + ' in Cairo.</p>\n</div></section>\n' +
    '<section class="band rule"><div class="wrap">\n<div class="faq">\n' +
    q.map(x => '<div><h2>' + esc(x[0]) + '</h2>\n' + x[1].map(p => '<p>' + esc(p) + '</p>').join('\n') + '</div>').join('\n') +
    '\n</div>\n<div class="after-grid"><a class="btn btn-primary" href="index.html#apartments">See the apartments</a> <a class="btn btn-line" href="' + esc(waLink()) + '" rel="noopener">Ask on WhatsApp</a></div>\n</div></section>';
  return pageShell({ root, file, title, desc, image: 'media/hero.jpg', cta: { href: 'index.html#apartments', label: 'Book a stay' }, body,
    jsonld: [{ '@context': 'https://schema.org', '@graph': [
      { '@type': 'FAQPage', '@id': abs(file), mainEntity: q.map(x => ({ '@type': 'Question', name: x[0], acceptedAnswer: { '@type': 'Answer', text: x[1].join(' ') } })) },
      crumbLd([['Questions', abs(file)]])
    ] }] });
}

/* ------------------------------------------------------------------ owners, terms, privacy */
/* Plain text pages. Their wording lives here: edit it, then run this script again.
   A paragraph is a string, or { html: '...' } when it needs a link.
   Check-in times, house rules, areas and the review line are read from index.html, so they stay in step.
   Nothing here states cancellation terms: the owner keeps those off the site. */
const PAGES_UPDATED = '17 December 2026';   // change this when the wording of terms.html or privacy.html changes
const para = p => '<p>' + (p && p.html ? p.html : esc(p)) + '</p>';
const reach = 'WhatsApp ' + waShown + (CONFIG.email ? ' or at ' + CONFIG.email : '');
function textPage(o) {
  // o: file, crumb, title, desc, h1, lede, sections [[heading, [paragraphs]]], after (html), updated
  const root = '';
  const body =
    '<section class="page-top"><div class="wrap">\n' + crumbs(root, [[o.crumb]]) + '\n<h1>' + esc(o.h1) + '</h1>\n<p class="lede">' + esc(o.lede) + '</p>\n</div></section>\n' +
    '<section class="band rule"><div class="wrap">\n<div class="faq">\n' +
    o.sections.map(x => '<div><h2>' + esc(x[0]) + '</h2>\n' + x[1].map(para).join('\n') + '</div>').join('\n') +
    '\n</div>\n' + (o.after || '') + (o.updated ? '<p class="fine updated">Last updated ' + esc(o.updated) + '.</p>\n' : '') + '</div></section>';
  return pageShell({ root, file: o.file, title: o.title, desc: o.desc, image: 'media/hero.jpg', cta: { href: 'index.html#apartments', label: 'Book a stay' }, body,
    jsonld: [{ '@context': 'https://schema.org', '@graph': [
      { '@type': 'WebPage', '@id': abs(o.file), url: abs(o.file), name: o.title, description: o.desc, isPartOf: { '@id': BASE + '/#website' }, about: { '@id': businessId } },
      crumbLd([[o.crumb, abs(o.file)]])
    ] }] });
}
/* Owners page. Set by the owner (17 Dec 2026): K Cribs leases and manages in all areas, not only Zamalek,
   inside compounds or outside them; it takes apartments, chalets, villas and whole buildings; Airbnb and
   Booking.com are only examples of the platforms it lists on, and it has its own guests.
   These two lists are for owners only. The areas guests can book are in index.html (AREAS). */
const OWNER_AREAS = ['Zamalek', 'Dokki', 'Sheikh Zayed', '6th of October', 'New Cairo', 'the North Coast'];
const OWNER_TYPES = ['apartments', 'chalets', 'villas', 'whole buildings'];
function ownersPage() {
  const ask = 'Hello ' + BRAND + ', I own a property and would like to talk about working with you.';
  return textPage({
    file: 'owners.html', crumb: 'For owners',
    title: 'For property owners in Cairo and the North Coast | ' + BRAND,
    desc: BRAND + ' leases and manages ' + joinNames(OWNER_TYPES) + ' in ' + joinNames(OWNER_AREAS) + ', and runs them as design-led short stays.',
    h1: 'Own a property?',
    lede: BRAND + ' leases and manages homes and runs them as design-led short stays.',
    sections: [
      ['What we take on', [cap(joinNames(OWNER_TYPES)) + '.']],
      ['Where', ['All areas, inside compounds or outside them: ' + joinNames(OWNER_AREAS) + '.']],
      ['What we do', [
        'We design and furnish the property and photograph it. We host the guests and look after housekeeping and maintenance.',
        'We list it on several booking platforms, Airbnb and Booking.com among them, and we have our own guests who book direct.']],
      ['Two ways to work with us', [
        'Lease. We rent your property on a long lease and pay you a fixed rent every month.',
        'Management. We run the property for you and share the income from bookings.',
        'Tell us which you prefer, or ask us which suits your property.']],
      ['Our record', [statement]],
      ['Tell us about your property', ['Send us the area, the type of property, the number of bedrooms and bathrooms, and a few photos. We reply on WhatsApp.']]
    ],
    after: '<div class="after-grid"><a class="btn btn-primary" href="' + esc(waLink(ask)) + '" rel="noopener">Message us on WhatsApp</a>' +
      (CONFIG.email ? ' <a class="btn btn-line" href="mailto:' + esc(CONFIG.email) + '?subject=' + encodeURIComponent('My property') + '">Email us</a>' : '') + '</div>\n'
  });
}
function termsPage() {
  const pol = CONFIG.policies;
  return textPage({
    file: 'terms.html', crumb: 'Terms',
    title: 'Terms | ' + BRAND + ' Cairo apartments',
    desc: 'How booking and staying with ' + BRAND + ' in Cairo works: requests, prices, check-in and check-out, house rules and extras.',
    h1: 'Terms',
    lede: 'How booking and staying with ' + BRAND + ' works.',
    sections: [
      ['Who we are', [BRAND + ' hosts design-led apartments in Cairo, Egypt. Reach us on ' + reach + '.']],
      ['Booking', [
        'Sending a request from this site does not make a booking, and nothing is charged when you send one.',
        'We check the calendar and reply on WhatsApp with the final price for your stay and ' + (CONFIG.cardPayments ? 'a secure payment link.' : 'how to pay.'),
        'Your stay is booked once we confirm it to you in writing.']],
      ['Prices', [
        'Rates on this site are in US dollars per night. They depend on the apartment' + (CONFIG.seasonalRates ? ' and the season' : '') + '.',
        'The price that applies to your stay is the one we confirm for your dates.',
        'Extras such as airport transfers and tours cost what the site lists, or what we quote when the price is on request.']],
      ['Arriving and leaving', [
        'Check-in is ' + lower(pol.checkIn) + ' and check-out is ' + lower(pol.checkOut) + '.',
        'Early check-in depends on availability and comes with an extra fee.',
        'Self check-in is available. We send the check-in details before you arrive.',
        'You can leave your luggage with us at any time.']],
      ['Guests and house rules', [
        'A booking covers the number of guests we confirm, up to the number the apartment sleeps.'].concat(
        pol.rules.length ? ['House rules in every apartment: ' + joinNames(pol.rules.map(lower)) + '.'] : [])],
      ['Extras', ['Tours, transfers and other extras are arranged by ' + BRAND + '. Some are carried out by drivers and guides we work with.']],
      ['This site', ['We keep the descriptions, photos and prices on this site up to date. If something on the site differs from what we confirm to you in writing, what we confirm applies.']],
      ['Your details', [{ html: 'How we handle your details is on the <a href="privacy.html">Privacy</a> page.' }]],
      ['Questions', [{ html: 'Ask us on ' + esc(reach) + ' before you book. Short answers are on the <a href="faq.html">Questions</a> page.' }]]
    ],
    updated: PAGES_UPDATED
  });
}
function privacyPage() {
  return textPage({
    file: 'privacy.html', crumb: 'Privacy',
    title: 'Privacy | ' + BRAND + ' Cairo apartments',
    desc: 'What ' + BRAND + ' does with the details you send when you ask about or book an apartment in Cairo.',
    h1: 'Privacy',
    lede: 'What ' + BRAND + ' does with your details.',
    sections: [
      ['What this site collects', [
        'This site has no accounts, sets no cookies and uses no advertising or tracking tools.',
        'The booking form does not save what you type. It puts your request into a WhatsApp message or an email, and you send it yourself.']],
      ['What you send us', ['A booking request carries the apartment, your dates, the number of guests and any extras you chose, with your name, phone number, email address and any note you add.']],
      ['How we use them', [
        'We use your details to answer your request, to confirm and arrange your stay and the extras you asked for, and to reach you about it.',
        'We do not sell your details.']],
      ['Who else sees them', [
        'Your messages travel through WhatsApp or your email provider, under their own privacy terms.',
        'If you book an extra, we give the driver or guide what they need to do it, such as your name, the time and the place.',
        'We pass details to the authorities only where the law requires it.']],
      ['Hosting and fonts', ['This site is hosted on GitHub Pages and loads its fonts from Google Fonts. When your browser loads a page, those services receive technical data such as your IP address, as with any website.']],
      ['How long we keep them', ['We keep booking messages and records for as long as we need them to run stays and keep our accounts.']],
      ['Your choices', ['Ask us what we hold about you, or ask us to correct or delete it, on ' + reach + '.']]
    ],
    updated: PAGES_UPDATED
  });
}

/* ------------------------------------------------------------------ index.html: pre-fill what the script draws */
function fill(html, id, inner) {
  const a = '<!--static:' + id + '-->', b = '<!--/static:' + id + '-->', block = a + inner + b;
  const i = html.indexOf(a);
  if (i !== -1) { const j = html.indexOf(b, i); if (j < 0) throw new Error('Unclosed marker: ' + id); return html.slice(0, i) + block + html.slice(j + b.length); }
  const re = new RegExp('(<[a-z0-9]+\\b[^>]*\\bid="' + id + '"[^>]*>)(</)');
  if (!re.test(html)) throw new Error('Container #' + id + ' not found, or not empty');
  return html.replace(re, (m, open, close) => open + block + close);
}
function block(html, name, inner, anchorRe, place) {   // a marked block outside any script-filled container
  const a = '<!--static:' + name + '-->', b = '<!--/static:' + name + '-->', blk = a + '\n' + inner + '\n' + b;
  const i = html.indexOf(a);
  if (i !== -1) { const j = html.indexOf(b, i); return html.slice(0, i) + blk + html.slice(j + b.length); }
  if (!anchorRe.test(html)) throw new Error('Anchor not found for block: ' + name);
  return html.replace(anchorRe, m => place === 'before' ? blk + '\n' + m : m + '\n' + blk);
}
function patchIndex() {
  const homeDesc = 'Design-led vacation rental apartments in Cairo, in ' + joinNames(live.map(a => a.name)) + '. ' + word(bedRange(units)[0]) + ' to ' + lower(word(bedRange(units)[1])) + ' bedrooms, some on the Nile. Book direct with ' + BRAND + ' and add tours, transfers and time on the Nile.';
  index = index.replace(/<meta name="description" content="[^"]*">/, () => '<meta name="description" content="' + esc(homeDesc) + '">');

  const business = {
    '@type': 'LodgingBusiness', '@id': businessId, name: BRAND, alternateName: [BRAND + ' Cairo', BRAND.replace(/\s+/g, '')],
    description: 'Design-led vacation rental apartments in Cairo, Egypt, in ' + joinNames(live.map(a => a.name)) + '. Entire private apartments, booked direct with the people who run them.',
    url: BASE + '/', logo: abs('media/logo-full.png'), image: [abs('media/hero.jpg')].concat(units.slice(0, 5).map(u => abs(u.photos[0]))),
    telephone: '+' + wa, address: { '@type': 'PostalAddress', addressLocality: 'Cairo', addressCountry: 'EG' },
    areaServed: live.map(a => ({ '@type': 'Place', name: a.name + ', Cairo, Egypt' })),
    priceRange: 'From ' + money(minFrom) + ' per night', petsAllowed: !/no pets/i.test(CONFIG.policies.rules.join(' ')),
    amenityFeature: CONFIG.essentials.map(n => ({ '@type': 'LocationFeatureSpecification', name: n, value: true })),
    sameAs: [insta, CONFIG.airbnbUrl].filter(Boolean)
  };
  if (CONFIG.email) business.email = CONFIG.email;
  if (CONFIG.since) business.foundingDate = String(CONFIG.since);
  if (clock(CONFIG.policies.checkIn)) business.checkinTime = clock(CONFIG.policies.checkIn);
  if (clock(CONFIG.policies.checkOut)) business.checkoutTime = clock(CONFIG.policies.checkOut);
  const graph = { '@context': 'https://schema.org', '@graph': [
    business,
    { '@type': 'WebSite', '@id': BASE + '/#website', url: BASE + '/', name: BRAND, publisher: { '@id': businessId }, inLanguage: 'en' },
    { '@type': 'ItemList', name: BRAND + ' apartments in Cairo', itemListElement: units.map((u, i) => ({ '@type': 'ListItem', position: i + 1, name: u.name, url: abs(aptFile(u)) })) }
  ] };
  const title = (/<title>([^<]*)<\/title>/.exec(index) || [, BRAND])[1];
  index = block(index, 'head',
    '<link rel="canonical" href="' + BASE + '/">\n' +
    '<meta property="og:type" content="website">\n<meta property="og:site_name" content="' + BRAND + '">\n' +
    '<meta property="og:title" content="' + esc(title) + '">\n<meta property="og:description" content="' + esc(homeDesc) + '">\n' +
    '<meta property="og:url" content="' + BASE + '/">\n<meta property="og:image" content="' + abs('media/hero.jpg') + '">\n' +
    '<meta name="twitter:card" content="summary_large_image">\n' + ld(graph),
    /<meta name="description" content="[^"]*">/, 'after');

  // a few rules the pre-filled HTML and the footer links need
  const css = '.card h3 a{text-decoration:none}\n' +
    '.foot-links{max-width:var(--max);margin:0 auto 26px;padding:0 var(--gutter);display:flex;flex-wrap:wrap;gap:8px 26px}\n' +
    '.foot-links a{color:var(--ink);text-decoration:underline;text-decoration-color:var(--accent);text-underline-offset:4px}';
  const ca = '/*static:css*/', cb = '/*/static:css*/', ci = index.indexOf(ca);
  if (ci !== -1) index = index.slice(0, ci) + ca + '\n' + css + '\n' + cb + index.slice(index.indexOf(cb, ci) + cb.length);
  else index = index.replace('</style>', () => ca + '\n' + css + '\n' + cb + '\n</style>');

  const first = CONFIG.heroSlides && CONFIG.heroSlides[0];
  if (first) index = fill(index, 'hero-arch', '<img class="on" src="' + esc(first.src) + '" alt="' + esc((unitById(first.unit) || { name: 'A ' + BRAND + ' apartment' }).name) + '">');
  index = fill(index, 'apt-summary', 'Apartments in ' + esc(joinNames(live.map(a => a.name))) + '.');
  index = fill(index, 'apt-grid', '\n' + units.map(u => cardHTML(u, '')).join('\n') + '\n');
  index = fill(index, 'area-list', '\n' + AREAS.map(a => '<li class="area-row' + (a.live ? '' : ' is-soon') + '"><h3>' + esc(a.name) + '</h3>\n<p>' + esc(a.desc) + '</p>\n' +
    (a.live ? '<a class="btn btn-line btn-small" href="' + areaFile(a) + '">See apartments</a>' : '<span class="soon">Coming soon</span>') + '</li>').join('\n') + '\n');
  index = fill(index, 'svc-groups', '\n' + SERVICES.map(g => '<div class="svc-group"><h3>' + esc(g.group) + '</h3>\n' + (g.note ? '<p class="svc-note">' + esc(g.note) + '</p>\n' : '') + '<ul class="svc-list">\n' + g.items.map(svcLi).join('\n') + '\n</ul></div>').join('\n') + '\n');
  index = fill(index, 'review-statement', esc(statement));
  index = fill(index, 'contact-list', '\n<li><span class="k">WhatsApp</span> <a href="' + esc(waLink()) + '" target="_blank" rel="noopener">' + esc(waShown) + '</a></li>\n' +
    (CONFIG.email ? '<li><span class="k">Email</span> <a href="mailto:' + esc(CONFIG.email) + '">' + esc(CONFIG.email) + '</a></li>\n' : '') +
    (insta ? '<li><span class="k">Instagram</span> <a href="' + esc(insta) + '" target="_blank" rel="noopener">@' + esc(CONFIG.instagram) + '</a></li>\n' : '') +
    '<li><span class="k">Where</span> <span>Cairo, Egypt</span></li>\n');

  index = block(index, 'foot-links',
    '  <nav class="foot-links" aria-label="More pages">' + live.map(a => '<a href="' + areaFile(a) + '">Apartments in ' + esc(a.name) + '</a>').join('') + '<a href="faq.html">Questions</a>' + MORE_PAGES.map(m => '<a href="' + m[0] + '">' + esc(m[1]) + '</a>').join('') + '</nav>',
    /<footer class="site-foot">/, 'after');

  const note = '   After changing sections 1 to 5, rebuild the static pages so search engines and AI assistants read the same thing:\n' +
    '   node tools/make-pages.js . ' + BASE + '   (rewrites apartments/, the area pages, faq.html, the owners, terms and privacy pages, and the pre-filled HTML on this page)';
  if (index.indexOf('node tools/make-pages.js') === -1)
    index = index.replace(/(   1\. SETTINGS\.[^\n]*\n)/, (m, a) => a + note + '\n');
  fs.writeFileSync(indexPath, index);
}

/* ------------------------------------------------------------------ pages.css */
const PAGE_CSS = `
/* ---- static pages (apartments/, area pages, faq.html, owners.html, terms.html, privacy.html) ---- */
.page-nav{display:flex;gap:24px}
.page-nav a{text-decoration:none;font-size:.95rem;color:var(--ink-dim);padding:6px 0}
.page-nav a:hover{color:var(--ink)}
@media (max-width:760px){.page-nav{display:none}}
.page-top{padding:clamp(26px,5vw,60px) 0 clamp(20px,3vw,34px)}
.page-top .wrap{display:grid;gap:14px}
.page-top h1{font-size:clamp(2.6rem,9vw,5.2rem);line-height:.96;letter-spacing:-.015em}
.page-top .lede{font-size:clamp(1.05rem,2vw,1.25rem);font-weight:300;max-width:34em}
.crumbs{font-size:.88rem;color:var(--ink-dim)}
.crumbs a,.prose a,.plain-list a,.glance a,.main-col p a,.unit-links a:not(.btn){text-decoration-color:var(--accent);text-underline-offset:4px}
.lead-photo{margin:0;aspect-ratio:3/2;overflow:hidden;border-radius:2px;background:var(--slot)}
.lead-photo img{width:100%;height:100%;object-fit:cover}
@media (max-width:640px){.lead-photo{aspect-ratio:4/3}}
.split{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,340px);gap:clamp(28px,5vw,72px);align-items:start}
.main-col{display:grid;gap:18px;min-width:0}
.main-col .summary{font-size:1.08rem}
.apt-sec h2{font-size:1.45rem}
.book-card{position:sticky;top:88px;border:1px solid var(--line-strong);background:var(--surface);padding:20px;display:grid;gap:12px}
.book-card .btn{width:100%}
@media (max-width:860px){.split{grid-template-columns:minmax(0,1fr)}.book-card{position:static;order:-1}}
.photo-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
@media (max-width:700px){.photo-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.photo-grid img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:2px;background:var(--slot)}
.after-grid{margin-top:26px;display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.glance-wrap{overflow-x:auto;border-top:1px solid var(--ink)}
table.glance{border-collapse:collapse;width:100%;min-width:640px;font-size:.96rem}
.glance th,.glance td{text-align:left;padding:12px 18px 12px 0;border-bottom:1px solid var(--line);vertical-align:top;font-weight:400}
.glance thead th{color:var(--ink-dim);font-size:.86rem}
.glance tbody th{font-family:var(--display);font-style:italic;font-size:1.15rem;white-space:nowrap}
.glance .num{font-variant-numeric:tabular-nums;white-space:nowrap}
.prose{display:grid;gap:14px;max-width:44rem}
.plain-list{list-style:none;margin:0;padding:0;border-top:1px solid var(--line-strong);max-width:52rem}
.plain-list li{padding:13px 0;border-bottom:1px solid var(--line)}
.plain-list b{font-weight:500}
.faq{display:grid;max-width:46rem;border-top:1px solid var(--ink)}
.faq div{padding:20px 0;border-bottom:1px solid var(--line);display:grid;gap:8px}
.faq h2{font-size:1.45rem}
.faq p{color:var(--ink-dim)}
.faq p a{color:var(--ink);text-decoration-color:var(--accent);text-underline-offset:4px}
.updated{margin-top:22px}
`;

/* ------------------------------------------------------------------ write everything */
function write(rel, text) { const p = path.join(SITE, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return rel; }
const written = [];
patchIndex(); written.push('index.html');
const style = /<style>([\s\S]*?)<\/style>/.exec(index);
written.push(write('pages.css', '/* Generated by tools/make-pages.js from the styles in index.html. Do not edit by hand. */\n' + style[1].trim() + '\n' + PAGE_CSS));
units.forEach(u => written.push(write(aptFile(u), apartmentPage(u))));
const areaPages = live.map(a => [a, areaPage(a)]).filter(x => x[1]);
areaPages.forEach(x => written.push(write(areaFile(x[0]), x[1])));
written.push(write('faq.html', faqPage()));
written.push(write('owners.html', ownersPage()));
written.push(write('terms.html', termsPage()));
written.push(write('privacy.html', privacyPage()));

const urls = [''].concat(areaPages.map(x => areaFile(x[0])), units.map(aptFile), ['faq.html'], MORE_PAGES.map(m => m[0]));
written.push(write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(u => '  <url><loc>' + esc(BASE + '/' + u) + '</loc><lastmod>' + TODAY + '</lastmod></url>').join('\n') + '\n</urlset>\n'));
written.push(write('robots.txt', '# ' + BRAND + '. Search engines and AI assistants are welcome to read every page.\nUser-agent: *\nAllow: /\nDisallow: /tools/\n\nSitemap: ' + BASE + '/sitemap.xml\n'));

const [lb0, lb1] = bedRange(units);
written.push(write('llms.txt',
  '# ' + BRAND + '\n\n' +
  '> Design-led vacation rental apartments in Cairo, Egypt, in ' + joinNames(live.map(a => a.name)) + '. Entire private apartments with ' + lower(word(lb0)) + ' to ' + lower(word(lb1)) + ' bedrooms, booked direct with the people who run them. ' + statement + '\n\n' +
  '## Apartments\n\n' + units.map(u => '- [' + u.name + '](' + abs(aptFile(u)) + '): ' + bedLabel(u) + ' in ' + areaName(u.area) + ', sleeps ' + u.sleeps + (u.rate != null ? ', from ' + money(fromRate(u)) + ' a night' : '') + '. ' + u.blurb).join('\n') + '\n\n' +
  '## Areas\n\n' + areaPages.map(x => '- [' + x[0].name + '](' + abs(areaFile(x[0])) + '): ' + x[0].desc).join('\n') + (soon.length ? '\n- Coming soon: ' + joinNames(soon.map(a => a.name)) + '.' : '') + '\n\n' +
  '## Booking\n\n' + faqItems().filter(x => /cost|book\?|check-in|check in|luggage|visitors|house rules|transfers/.test(x[0])).map(x => '- ' + x[0] + ' ' + x[1].join(' ')).join('\n') + '\n\n' +
  '## Contact\n\n- WhatsApp: ' + waShown + ' (' + waLink() + ')\n' + (CONFIG.email ? '- Email: ' + CONFIG.email + '\n' : '') + (insta ? '- Instagram: ' + insta + '\n' : '') +
  '- Website: ' + BASE + '/\n- Questions: ' + abs('faq.html') + '\n' + MORE_PAGES.map(m => '- ' + m[1] + ': ' + abs(m[0]) + '\n').join('')));

console.log('Site address: ' + BASE);
console.log('Apartments: ' + units.map(u => u.name).join(', '));
console.log('Skipped (sample): ' + (UNITS.filter(u => u.sample).map(u => u.name).join(', ') || 'none'));
console.log('Wrote ' + written.length + ' files:\n  ' + written.join('\n  '));
