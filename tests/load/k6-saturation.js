import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://api-loadtest:8080';
const MODE = (__ENV.LOAD_MODE || 'smoke').toLowerCase();

const systemErrorRate = new Rate('system_errors');
const domainRejectionCounter = new Counter('domain_rejections_4xx');
const idempotencyRaceErrors = new Counter('idempotency_race_500s');
const catalogDuration = new Trend('catalog_duration_ms', true);
const authDuration = new Trend('auth_duration_ms', true);
const checkoutDuration = new Trend('checkout_duration_ms', true);

function buildScenarios(mode) {
  if (mode === 'smoke') {
    return {
      browse_saturation: {
        executor: 'constant-vus',
        exec: 'browseScenario',
        vus: 5,
        duration: '10s',
      },
      auth_spike: {
        executor: 'constant-vus',
        exec: 'authScenario',
        vus: 2,
        duration: '10s',
      },
      checkout_race: {
        executor: 'constant-vus',
        exec: 'checkoutScenario',
        vus: 3,
        duration: '10s',
      },
      idempotency_race: {
        executor: 'per-vu-iterations',
        exec: 'idempotencyRaceScenario',
        vus: 6,
        iterations: 1,
        startTime: '2s',
      },
    };
  }

  if (mode === 'stress') {
    return {
      browse_saturation: {
        executor: 'ramping-vus',
        exec: 'browseScenario',
        startVUs: 10,
        stages: [
          { duration: '15s', target: 50 },
          { duration: '20s', target: 120 },
          { duration: '20s', target: 200 },
          { duration: '10s', target: 0 },
        ],
      },
      auth_spike: {
        executor: 'ramping-vus',
        exec: 'authScenario',
        startVUs: 2,
        stages: [
          { duration: '15s', target: 15 },
          { duration: '25s', target: 40 },
          { duration: '15s', target: 0 },
        ],
      },
      checkout_race: {
        executor: 'ramping-vus',
        exec: 'checkoutScenario',
        startVUs: 2,
        stages: [
          { duration: '15s', target: 15 },
          { duration: '25s', target: 40 },
          { duration: '15s', target: 0 },
        ],
      },
    };
  }

  // extreme: pushes a 512MB-1GB / 0.5-CPU single container past saturation
  return {
    browse_saturation: {
      executor: 'ramping-vus',
      exec: 'browseScenario',
      startVUs: 20,
      stages: [
        { duration: '15s', target: 100 },
        { duration: '20s', target: 250 },
        { duration: '25s', target: 450 },
        { duration: '10s', target: 0 },
      ],
    },
    auth_spike: {
      executor: 'ramping-vus',
      exec: 'authScenario',
      startVUs: 5,
      stages: [
        { duration: '15s', target: 30 },
        { duration: '25s', target: 80 },
        { duration: '15s', target: 0 },
      ],
    },
    checkout_race: {
      executor: 'ramping-vus',
      exec: 'checkoutScenario',
      startVUs: 5,
      stages: [
        { duration: '15s', target: 30 },
        { duration: '25s', target: 80 },
        { duration: '15s', target: 0 },
      ],
    },
    idempotency_race: {
      executor: 'per-vu-iterations',
      exec: 'idempotencyRaceScenario',
      vus: 20,
      iterations: 2,
      startTime: '20s',
    },
  };
}

export const options = {
  scenarios: buildScenarios(MODE),
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    system_errors: ['rate<0.05'],
    http_req_duration: ['p(95)<2000'],
  },
};

function recordOutcome(res, metricTrend) {
  if (metricTrend) {
    metricTrend.add(res.timings.duration);
  }
  const isSystemFailure = res.status === 0 || res.status >= 500;
  systemErrorRate.add(isSystemFailure);
  if (res.status >= 400 && res.status < 500) {
    domainRejectionCounter.add(1);
  }
  return !isSystemFailure;
}

export function setup() {
  let auth = null;
  let products = [];
  let variants = [];

  for (let attempt = 1; attempt <= 20; attempt++) {
    const readyRes = http.get(`${BASE_URL}/ready`);
    if (readyRes.status === 200) {
      const loginRes = http.post(
        `${BASE_URL}/api/auth/login`,
        JSON.stringify({ email: 'buyer@zentric.local', password: 'BuyerLocal12345' }),
        { headers: { 'Content-Type': 'application/json' } }
      );

      if (loginRes.status === 200) {
        auth = loginRes.json();
        const catalogRes = http.get(`${BASE_URL}/api/catalog/products/paged?page=1&size=50`);
        if (catalogRes.status === 200) {
          const paged = catalogRes.json();
          products = paged.items || [];
          variants = [];
          for (const p of products) {
            for (const v of p.variants || []) {
              if (v.canBeSold && v.availableStock > 0) {
                variants.push({ productId: p.id, variantId: v.id, stock: v.availableStock });
              }
            }
          }
          if (products.length > 0 && variants.length > 0) {
            break;
          }
        }
      }
    }
    sleep(1);
  }

  if (!auth) {
    throw new Error('QA buyer login did not become ready within 20s (bootstrap still running or failed).');
  }
  if (products.length === 0 || variants.length === 0) {
    throw new Error('No sellable seeded variants found in catalog within 20s.');
  }

  return {
    token: auth.token,
    buyerId: auth.userId,
    productIds: products.map((p) => p.id),
    variants,
    raceKeyPrefix: `race-${Date.now()}`,
  };
}

export function browseScenario(data) {
  const pick = data.productIds[Math.floor(Math.random() * data.productIds.length)];
  const requests = [
    ['GET', `${BASE_URL}/api/catalog/home`],
    ['GET', `${BASE_URL}/api/catalog/products/paged?page=1&size=20`],
    ['GET', `${BASE_URL}/api/catalog/categories`],
    ['GET', `${BASE_URL}/api/catalog/products/${pick}`],
  ];

  const responses = http.batch(requests);
  for (const res of responses) {
    recordOutcome(res, catalogDuration);
    check(res, {
      'catalog status < 500': (r) => r.status > 0 && r.status < 500,
    });
  }
  sleep(0.2);
}

export function authScenario() {
  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: 'buyer@zentric.local', password: 'BuyerLocal12345' }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  recordOutcome(loginRes, authDuration);
  check(loginRes, {
    'login 200': (r) => r.status === 200,
  });

  if (loginRes.status === 200) {
    const token = loginRes.json('token');
    const meRes = http.get(`${BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    recordOutcome(meRes, authDuration);
  }
  sleep(0.2);
}

export function checkoutScenario(data) {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${data.token}`,
  };

  const cartRes = http.post(`${BASE_URL}/api/orders/cart`, null, { headers });
  recordOutcome(cartRes, checkoutDuration);
  if (cartRes.status !== 200) {
    sleep(0.2);
    return;
  }

  const orderId = cartRes.json();
  const v = data.variants[Math.floor(Math.random() * data.variants.length)];

  const addRes = http.post(
    `${BASE_URL}/api/orders/cart/items`,
    JSON.stringify({
      orderId,
      variantId: v.variantId,
      quantity: 1,
      buyerId: data.buyerId,
    }),
    { headers }
  );
  recordOutcome(addRes, checkoutDuration);
  if (addRes.status !== 200) {
    sleep(0.1);
    return;
  }

  const checkoutRes = http.post(`${BASE_URL}/api/orders/${orderId}/checkout`, null, { headers });
  recordOutcome(checkoutRes, checkoutDuration);
  check(checkoutRes, {
    'checkout atomic (200 or domain 400)': (r) => r.status === 200 || r.status === 400,
  });

  if (checkoutRes.status === 200) {
    const payRes = http.post(`${BASE_URL}/api/orders/${orderId}/pay`, null, { headers });
    recordOutcome(payRes, checkoutDuration);
  }
  sleep(0.1);
}

export function idempotencyRaceScenario(data) {
  const sharedKey = `${data.raceKeyPrefix}-iter-${__ITER}`;
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${data.token}`,
    'Idempotency-Key': sharedKey,
  };

  const res = http.post(`${BASE_URL}/api/orders/cart`, null, { headers });
  recordOutcome(res, checkoutDuration);
  if (res.status === 0 || res.status >= 500) {
    idempotencyRaceErrors.add(1);
  }
  check(res, {
    'idempotency race no 500/EOF': (r) => r.status > 0 && r.status < 500,
  });
}

function summarizeTrend(metric) {
  const v = metric ? metric.values : {};
  return {
    avg: Number((v.avg || 0).toFixed(2)),
    p50: Number((v.med || 0).toFixed(2)),
    p95: Number((v['p(95)'] || 0).toFixed(2)),
    p99: Number((v['p(99)'] || 0).toFixed(2)),
    max: Number((v.max || 0).toFixed(2)),
  };
}

export function handleSummary(data) {
  const reqs = data.metrics.http_reqs ? data.metrics.http_reqs.values : {};
  const sysErr = data.metrics.system_errors ? data.metrics.system_errors.values : {};
  const domRej = data.metrics.domain_rejections_4xx ? data.metrics.domain_rejections_4xx.values : {};
  const idemErr = data.metrics.idempotency_race_500s ? data.metrics.idempotency_race_500s.values : {};

  const compact = {
    mode: MODE,
    requests_total: reqs.count || 0,
    rps_avg: Number((reqs.rate || 0).toFixed(2)),
    overall_latency_ms: summarizeTrend(data.metrics.http_req_duration),
    by_flow_ms: {
      catalog_read: summarizeTrend(data.metrics.catalog_duration_ms),
      auth_login_me: summarizeTrend(data.metrics.auth_duration_ms),
      cart_checkout_pay: summarizeTrend(data.metrics.checkout_duration_ms),
    },
    system_error_rate_pct: Number(((sysErr.rate || 0) * 100).toFixed(2)),
    domain_rejections_4xx: domRej.count || 0,
    idempotency_race_failures: idemErr.count || 0,
  };

  return {
    '/results/summary.json': JSON.stringify(compact, null, 2),
    stdout: `\n=== ZENTRIC K6 SUMMARY (${MODE.toUpperCase()}) ===\n${JSON.stringify(compact, null, 2)}\n`,
  };
}
