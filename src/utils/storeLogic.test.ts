import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateDailyAnalytics,
  buildSingleChannelStorePatch,
  buildStoreShareUrl,
  buildWhatsAppCartOrderMessage,
  buildWhatsAppCartOrderUrl,
  buildWhatsAppProductUrl,
  calculateCartTotals,
  computeChatClickRate,
  computeLiveAnalytics,
  cosineSimilarity,
  countTrackedCarts,
  createSubscriptionForPlan,
  detectBuyerDevice,
  extractStoreSlugFromLocation,
  formatCurrency,
  formatEventLocation,
  formatRelativeTime,
  generateOrderNumber,
  getActiveDmChannel,
  getPlatformUrl,
  getProductCoverImageUrl,
  getProductMediaList,
  inferApproxGeoFromTimezone,
  inferBuyerSource,
  inferMediaTypeFromUrl,
  isSafeMediaUrl,
  normalizeDmLink,
  sanitizeUsername,
  summarizeAnalytics,
  upsertTrackedCart,
  validateAuthCredentials,
  validateDmLink,
  validateProductInput,
} from './storeLogic';
import type {AnalyticsEvent, CartItem, Product, TrackedCart} from '../types';

test('sanitizeUsername cleans punctuation and uppercases', () => {
  assert.equal(sanitizeUsername('  My Shop! @2026  '), 'myshop2026');
  assert.equal(sanitizeUsername('studio_one-test'), 'studio_one-test');
});

test('formatCurrency formats whole and fractional prices cleanly', () => {
  assert.equal(formatCurrency(32, 'USD'), '$32');
  assert.equal(formatCurrency(32.5, 'USD'), '$32.50');
  assert.equal(formatCurrency(1500, 'INR'), '₹1,500');
});

test('calculateCartTotals computes total quantity and subtotal', () => {
  const items: CartItem[] = [
    {
      productId: 'p1',
      name: 'Canvas Tote',
      unitPrice: 25,
      originalPrice: 30,
      image: '',
      category: 'Bags',
      quantity: 2,
    },
    {
      productId: 'p2',
      name: 'Keychain',
      unitPrice: 12.5,
      originalPrice: 12.5,
      image: '',
      category: 'Accessories',
      quantity: 3,
    },
  ];
  assert.deepEqual(calculateCartTotals(items), {totalQuantity: 5, subtotal: 87.5});
});

test('buildStoreShareUrl creates short links, prefers verified custom domains, and extracts slugs', () => {
  assert.equal(
    buildStoreShareUrl('myshop', 'https://stora.app/'),
    'https://stora.app/myshop'
  );
  assert.equal(
    buildStoreShareUrl('myshop', 'https://stora.app/', {
      customDomain: 'https://MYBRAND.STORE/',
      customDomainStatus: 'verified',
    }),
    'https://mybrand.store'
  );
  assert.equal(
    buildStoreShareUrl('myshop', 'https://stora.app/', {
      customDomain: 'mybrand.store',
      customDomainStatus: 'pending',
    }),
    'https://stora.app/myshop'
  );
  assert.equal(
    buildStoreShareUrl('myshop', 'https://stora.app/', {
      storeDomainSuffix: 'stora.store',
    }),
    'https://myshop.stora.store'
  );
  assert.deepEqual(
    extractStoreSlugFromLocation('/myshop', '?product=p1'),
    {storeSlug: 'myshop', productId: 'p1'}
  );
  assert.deepEqual(
    extractStoreSlugFromLocation('/s/myshop', '?product=p1'),
    {storeSlug: 'myshop', productId: 'p1'}
  );
  assert.deepEqual(
    extractStoreSlugFromLocation('/store/myshop', '?product=p1'),
    {storeSlug: 'myshop', productId: 'p1'}
  );
  assert.deepEqual(
    extractStoreSlugFromLocation('/pricing', ''),
    {storeSlug: null, productId: null}
  );
  assert.deepEqual(
    extractStoreSlugFromLocation('/', '?store=legacyshop&product=p2'),
    {storeSlug: 'legacyshop', productId: 'p2'}
  );
});

test('buildWhatsAppProductUrl includes product, quantity, price and phone digits', () => {
  const product: Product = {
    id: 'prod_1',
    name: 'Linen Shirt',
    price: 45,
    salePrice: 39,
    category: 'Apparel',
    available: true,
    stockQty: 5,
    sku: 'LS-1',
    description: 'Breathable shirt',
    image: '',
    views: 0,
    clicks: 0,
    createdAt: '2026-12-24',
    updatedAt: '2026-12-24',
  };
  const url = buildWhatsAppProductUrl({
    phone: '+1 (555) 010-2233',
    product,
    storeUsername: 'linenhouse',
    currency: 'USD',
    origin: 'https://stora.app',
    quantity: 2,
  });
  assert.ok(url.startsWith('https://wa.me/15550102233?text='));
  const decoded = decodeURIComponent(url.split('text=')[1]);
  assert.ok(decoded.includes('Linen Shirt'));
  assert.ok(decoded.includes('Quantity: 2'));
  assert.ok(decoded.includes('Total: $78'));
});

test('buildWhatsAppCartOrderUrl builds multi-item cart receipt', () => {
  const items: CartItem[] = [
    {
      productId: 'p1',
      name: 'Mug',
      unitPrice: 15,
      originalPrice: 15,
      image: '',
      category: 'Home',
      quantity: 2,
    },
    {
      productId: 'p2',
      name: 'Saucer',
      unitPrice: 10,
      originalPrice: 12,
      image: '',
      category: 'Home',
      quantity: 1,
    },
  ];
  const message = buildWhatsAppCartOrderMessage({
    storeName: 'Clay Shop',
    storeUsername: 'clayshop',
    orderNumber: 'ORD-101',
    items,
    currency: 'USD',
    customerName: 'Alex',
    customerPhone: '5551234',
    customerAddress: '12 Main St',
    note: 'Gift wrap please',
    origin: 'https://stora.app',
  });
  assert.ok(message.includes('ORD-101'));
  assert.ok(message.includes('Mug × 2 — $30'));
  assert.ok(message.includes('Subtotal: $40'));
  assert.ok(message.includes('Gift wrap please'));
  const url = buildWhatsAppCartOrderUrl({
    phone: '+91 9876543210',
    storeName: 'Clay Shop',
    storeUsername: 'clayshop',
    orderNumber: 'ORD-101',
    items,
    currency: 'USD',
  });
  assert.ok(url.startsWith('https://wa.me/919876543210?text='));
});

test('analytics summarization and daily buckets count real events accurately', () => {
  const today = new Date('2026-12-24T12:00:00Z');
  const events: AnalyticsEvent[] = [
    {id: '1', type: 'store_visit', timestamp: '2026-12-24T08:00:00Z'},
    {id: '2', type: 'store_visit', timestamp: '2026-12-24T09:00:00Z'},
    {id: '3', type: 'product_view', productId: 'p1', timestamp: '2026-12-24T09:05:00Z'},
    {id: '4', type: 'chat_click', platform: 'whatsapp', productId: 'p1', timestamp: '2026-12-24T09:10:00Z'},
    {id: '5', type: 'order_sent', platform: 'instagram', timestamp: '2026-12-23T10:00:00Z'},
  ];
  const summary = summarizeAnalytics(events);
  assert.equal(summary.storeVisits, 2);
  assert.equal(summary.productViews, 1);
  assert.equal(summary.chatClicks, 1);
  assert.equal(summary.ordersSent, 1);
  assert.equal(summary.whatsappClicks, 1);
  assert.equal(summary.instagramClicks, 1);
  assert.equal(computeChatClickRate(summary.chatClicks + summary.ordersSent, summary.storeVisits), '100.0');

  const daily = aggregateDailyAnalytics(events, 7, today);
  assert.equal(daily.length, 7);
  assert.equal(daily[6].visits, 2);
  assert.equal(daily[5].clicks, 1);
});

test('createSubscriptionForPlan sets trial and pending_payment cleanly', () => {
  const now = new Date('2026-12-24T00:00:00Z');
  const trial = createSubscriptionForPlan('FREE_TRIAL', now);
  assert.equal(trial.status, 'trial');
  assert.ok(trial.trialEndsAt !== null);

  const monthly = createSubscriptionForPlan('MONTHLY', now);
  assert.equal(monthly.status, 'pending_payment');
  assert.equal(monthly.price, 20);
  assert.equal(monthly.paddlePriceId, 'pri_01manc3wz3x91kj6j77jpkvdjv');
  assert.equal(monthly.paymentProviderConnected, false);

  const yearly = createSubscriptionForPlan('YEARLY', now);
  assert.equal(yearly.status, 'pending_payment');
  assert.equal(yearly.price, 240);
  assert.equal(yearly.paddlePriceId, 'pri_01manc65r8rj88zexvkmzf0tsk');
  assert.equal(yearly.paymentProviderConnected, false);
});

test('validateAuthCredentials and validateProductInput reject invalid input', () => {
  assert.ok(validateAuthCredentials({mode: 'signup', fullName: '', email: 'a@b.com', password: 'secret'}));
  assert.ok(validateAuthCredentials({mode: 'login', email: 'bad-email', password: 'secret'}));
  assert.ok(validateAuthCredentials({mode: 'login', email: 'a@b.com', password: '123'}));
  assert.equal(validateAuthCredentials({mode: 'login', email: 'a@b.com', password: 'password123'}), null);

  assert.ok(validateProductInput({name: '', price: '10', salePrice: ''}));
  assert.ok(validateProductInput({name: 'Cap', price: '0', salePrice: ''}));
  assert.ok(validateProductInput({name: 'Cap', price: '20', salePrice: '25'}));
  assert.equal(validateProductInput({name: 'Cap', price: '20', salePrice: '15'}), null);
});

test('cosineSimilarity handles identical, orthogonal, and mismatched vectors', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 0], [1, 0]) - 1) < 1e-9);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 1]) - 0) < 1e-9);
  assert.equal(cosineSimilarity([1], [1, 2]), 0);
  assert.equal(generateOrderNumber(0), 'ORD-101');
});

test('upsertTrackedCart tracks buyer additions, updates, sends, and unread counts', () => {
  const itemA: CartItem = {
    productId: 'p1',
    name: 'Linen Tote',
    unitPrice: 24,
    originalPrice: 28,
    image: '',
    category: 'Bags',
    quantity: 1,
  };
  const step1 = upsertTrackedCart([], {
    id: 'cart_1',
    storeUsername: 'mayalinen',
    currency: 'USD',
    items: [itemA],
    lastAction: 'Added Linen Tote × 1',
    updatedAt: '2026-12-24T12:00:00Z',
  });
  assert.equal(step1.carts.length, 1);
  assert.equal(step1.cart.buyerLabel, 'Visitor #101');
  assert.equal(step1.cart.subtotal, 24);
  assert.equal(step1.cart.totalQuantity, 1);
  assert.equal(step1.cart.status, 'active');
  assert.equal(step1.cart.unread, true);

  // Send cart to WhatsApp with buyer name
  const step2 = upsertTrackedCart(step1.carts, {
    id: 'cart_1',
    storeUsername: 'mayalinen',
    currency: 'USD',
    items: [{...itemA, quantity: 2}],
    lastAction: 'Sent order on WhatsApp (ORD-101)',
    status: 'sent',
    orderNumber: 'ORD-101',
    customerName: 'Alex Rivera',
    customerPhone: '+15551234',
    platform: 'whatsapp',
    updatedAt: '2026-12-24T12:02:00Z',
  });
  assert.equal(step2.carts.length, 1);
  assert.equal(step2.cart.buyerLabel, 'Alex Rivera');
  assert.equal(step2.cart.subtotal, 48);
  assert.equal(step2.cart.totalQuantity, 2);
  assert.equal(step2.cart.status, 'sent');

  const counts = countTrackedCarts(step2.carts);
  assert.deepEqual(counts, {
    activeCount: 0,
    unreadCount: 1,
    sentCount: 1,
    totalCount: 1,
  });

  // Clearing an active cart marks it cleared
  const step3 = upsertTrackedCart(
    [{...step1.cart, status: 'active'} as TrackedCart],
    {
      id: 'cart_1',
      storeUsername: 'mayalinen',
      currency: 'USD',
      items: [],
      lastAction: 'Cleared cart',
      updatedAt: '2026-12-24T12:05:00Z',
    }
  );
  assert.equal(step3.cart.status, 'cleared');
  assert.equal(step3.cart.totalQuantity, 0);

  assert.equal(
    formatRelativeTime('2026-12-24T12:04:55Z', new Date('2026-12-24T12:05:00Z')),
    'Just now'
  );
  assert.equal(
    formatRelativeTime('2026-12-24T12:02:00Z', new Date('2026-12-24T12:05:00Z')),
    '3m ago'
  );
});

test('detectBuyerDevice, inferBuyerSource, and cart activityLog record buyer context', () => {
  assert.equal(
    detectBuyerDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'),
    'iPhone · Safari'
  );
  assert.equal(
    detectBuyerDevice('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36'),
    'Android · Chrome'
  );
  assert.equal(
    detectBuyerDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/126.0 Safari/537.36'),
    'Mac · Chrome'
  );
  assert.equal(inferBuyerSource(''), 'Direct Link');
  assert.equal(inferBuyerSource('https://l.instagram.com/'), 'Instagram');
  assert.equal(inferBuyerSource('https://wa.me/15551234'), 'WhatsApp');
  assert.equal(inferBuyerSource('https://www.google.com/search?q=stora'), 'Google Search');

  const first = upsertTrackedCart([], {
    id: 'cart_ctx',
    storeUsername: 'shopx',
    currency: 'USD',
    items: [],
    customerName: 'Maya Patel',
    buyerLocation: 'Austin, TX',
    buyerDevice: 'iPhone · Safari',
    buyerSource: 'Instagram',
    lastAction: 'Updated buyer details (Maya Patel)',
    updatedAt: '2026-12-24T12:00:00Z',
  });
  assert.equal(first.cart.buyerLocation, 'Austin, TX');
  assert.equal(first.cart.buyerDevice, 'iPhone · Safari');
  assert.equal(first.cart.buyerSource, 'Instagram');
  assert.equal(first.cart.activityLog?.length, 1);
  assert.equal(first.cart.activityLog?.[0].action, 'Updated buyer details (Maya Patel)');

  const second = upsertTrackedCart(first.carts, {
    id: 'cart_ctx',
    storeUsername: 'shopx',
    currency: 'USD',
    items: [
      {
        productId: 'p1',
        name: 'Tee',
        unitPrice: 20,
        originalPrice: 20,
        image: '',
        category: 'Tops',
        quantity: 1,
      },
    ],
    lastAction: 'Added Tee × 1 to cart',
    updatedAt: '2026-12-24T12:01:00Z',
  });
  assert.equal(second.cart.buyerLocation, 'Austin, TX');
  assert.equal(second.cart.activityLog?.length, 2);
  assert.equal(second.cart.activityLog?.[0].action, 'Added Tee × 1 to cart');
});

test('single DM link helpers validate, normalize, and clear other channels', () => {
  assert.equal(normalizeDmLink('whatsapp', '+1 (555) 010-2233'), 'https://wa.me/15550102233');
  assert.equal(normalizeDmLink('instagram', 'ig.me/m/myshop'), 'https://ig.me/m/myshop');
  assert.equal(normalizeDmLink('messenger', 'm.me/myshop'), 'https://m.me/myshop');

  assert.equal(validateDmLink('whatsapp', 'https://wa.me/15550102233'), null);
  assert.equal(validateDmLink('instagram', 'https://ig.me/m/myshop'), null);
  assert.equal(validateDmLink('messenger', 'https://m.me/myshop'), null);

  assert.ok(validateDmLink('instagram', '@myshop'));
  assert.ok(validateDmLink('messenger', 'javascript:alert(1)'));
  assert.ok(validateDmLink('whatsapp', 'https://example.com/not-whatsapp'));

  assert.equal(getPlatformUrl({platform: 'instagram', handle: 'javascript:alert(1)'}), '');
  assert.equal(
    getPlatformUrl({platform: 'instagram', handle: 'https://ig.me/m/myshop'}),
    'https://ig.me/m/myshop'
  );
  assert.ok(
    getPlatformUrl({
      platform: 'whatsapp',
      handle: 'https://wa.me/15550102233',
      fallbackText: 'Hi',
    }).includes('text=Hi')
  );

  const patch = buildSingleChannelStorePatch('instagram', 'ig.me/m/harbor');
  assert.deepEqual(patch, {
    defaultPlatform: 'instagram',
    whatsapp: '',
    instagram: 'https://ig.me/m/harbor',
    messenger: '',
  });

  assert.deepEqual(getActiveDmChannel(patch), {
    platform: 'instagram',
    link: 'https://ig.me/m/harbor',
  });
});

test('isSafeMediaUrl, inferMediaTypeFromUrl, and product media helpers validate and pick cover media', () => {
  assert.equal(isSafeMediaUrl('https://cdn.example.com/photo.jpg'), true);
  assert.equal(isSafeMediaUrl('/src/assets/images/demo.jpg'), true);
  assert.equal(isSafeMediaUrl('//evil.com/x.png'), false);
  assert.equal(isSafeMediaUrl('data:image/jpeg;base64,AAAA'), true);
  assert.equal(isSafeMediaUrl('data:video/mp4;base64,AAAA'), true);
  assert.equal(isSafeMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeMediaUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);

  assert.equal(inferMediaTypeFromUrl('https://cdn.example.com/clip.mp4?v=1'), 'video');
  assert.equal(inferMediaTypeFromUrl('data:video/webm;base64,AAAA'), 'video');
  assert.equal(inferMediaTypeFromUrl('https://cdn.example.com/item.webp'), 'image');

  const mediaList = getProductMediaList({
    id: 'p1',
    image: '/fallback.jpg',
    media: [
      {id: 'm1', type: 'video', url: 'https://cdn.example.com/intro.mp4'},
      {id: 'm2', type: 'image', url: 'https://cdn.example.com/front.jpg'},
      {id: 'bad', type: 'image', url: 'javascript:alert(1)'},
    ],
  });
  assert.equal(mediaList.length, 2);
  assert.deepEqual(
    getProductCoverImageUrl({
      id: 'p1',
      image: '/fallback.jpg',
      media: mediaList,
    }),
    {
      url: 'https://cdn.example.com/front.jpg',
      isVideo: true,
      mediaCount: 2,
    }
  );
  assert.deepEqual(
    getProductCoverImageUrl({id: 'p2', image: '/legacy.jpg'}),
    {url: '/legacy.jpg', isVideo: false, mediaCount: 1}
  );
});

test('inferApproxGeoFromTimezone and computeLiveAnalytics return accurate metrics and real pins', () => {
  const geo = inferApproxGeoFromTimezone('America/Los_Angeles');
  assert.ok(geo);
  assert.equal(geo.city, 'Los Angeles');
  assert.equal(geo.country, 'US');
  assert.equal(geo.approxGeo, true);
  assert.equal(inferApproxGeoFromTimezone(''), null);

  assert.equal(formatEventLocation({city: 'London', country: 'GB'}), 'London, GB');
  assert.equal(formatEventLocation({}), 'Unknown location');

  const now = new Date('2026-12-24T12:00:00Z');
  const events: AnalyticsEvent[] = [
    {
      id: 'e1',
      type: 'store_visit',
      city: 'New York',
      country: 'US',
      lat: 40.71,
      lng: -74.0,
      timestamp: '2026-12-24T11:58:00Z',
    },
    {
      id: 'e2',
      type: 'store_visit',
      city: 'London',
      country: 'GB',
      lat: 51.51,
      lng: -0.13,
      timestamp: '2026-12-24T09:00:00Z',
    },
    {
      id: 'e3',
      type: 'chat_click',
      productName: 'Canvas Tote',
      platform: 'whatsapp',
      city: 'New York',
      country: 'US',
      lat: 40.71,
      lng: -74.0,
      timestamp: '2026-12-24T11:59:00Z',
    },
    {
      id: 'e4',
      type: 'product_view',
      productName: 'Canvas Tote',
      timestamp: '2026-12-23T10:00:00Z',
    },
  ];
  const live = computeLiveAnalytics(events, now);
  assert.equal(live.visitorsNow, 1);
  assert.equal(live.totalVisits, 2);
  assert.equal(live.productViews, 1);
  assert.equal(live.chatClicks, 1);
  assert.equal(live.visitDeltaPct, null);
  assert.equal(live.clickDeltaPct, null);
  assert.equal(live.pins.length, 3);
  assert.equal(live.pins[0].kind, 'chat_click');
  assert.equal(live.topLocations[0].label, 'New York, US');
  assert.equal(live.topLocations[0].chatClicks, 1);
  assert.equal(live.topLocations[0].count, 2);
});

