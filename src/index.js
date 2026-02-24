import fs from 'node:fs';

function parseEnvFile(filePath) {
  const out = {};
  if (!filePath || !fs.existsSync(filePath)) return out;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf('=');
    if (i <= 0) continue;
    const k = s.slice(0, i).trim();
    const v = s.slice(i + 1).trim();
    out[k] = v;
  }
  return out;
}

function buildUrl(baseUrl, path, query) {
  const url = new URL(path, baseUrl);
  if (query && typeof query === 'object') {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      if (Array.isArray(v)) {
        for (const item of v) url.searchParams.append(k, String(item));
      } else {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

async function callApi({ baseUrl, timeoutMs, apiKey, path, method = 'GET', query, body }) {
  const url = buildUrl(baseUrl, path, query);
  const headers = {
    Authorization: `Basic ${Buffer.from(`API_KEY:${apiKey}`).toString('base64')}`,
    Accept: 'application/json'
  };
  const init = { method, headers, signal: AbortSignal.timeout(timeoutMs ?? 30000) };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, init);
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    throw new Error(`Intervals API ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  }
  return data;
}

export default function register(api) {
  const cfg = api.config?.plugins?.entries?.['intervals-icu']?.config || {};
  const baseUrl = cfg.baseUrl || 'https://intervals.icu';
  const timeoutMs = cfg.timeoutMs || 30000;
  const envFromFile = parseEnvFile(cfg.credentialsFile || '/home/node/.opencode/intervals-icu.env');
  const apiKey = process.env[cfg.apiKeyEnv || 'INTERVALS_ICU_API_KEY'] || envFromFile[cfg.apiKeyEnv || 'INTERVALS_ICU_API_KEY'];
  const athleteId = process.env[cfg.athleteIdEnv || 'INTERVALS_ICU_ATHLETE_ID'] || envFromFile[cfg.athleteIdEnv || 'INTERVALS_ICU_ATHLETE_ID'];

  api.registerService({
    id: 'intervals-icu',
    start: async () => {
      if (!apiKey || !athleteId) {
        api.logger.error('[intervals-icu] Missing credentials. Set API key and athlete id in credentialsFile.');
      } else {
        api.logger.info('[intervals-icu] Started');
      }
    },
    stop: async () => {
      api.logger.info('[intervals-icu] Stopped');
    }
  });

  const ensureAuth = () => {
    if (!apiKey || !athleteId) {
      throw new Error('Missing Intervals credentials. Check intervals-icu credentialsFile.');
    }
  };

  api.registerTool({
    name: 'intervals_icu_request',
    description: 'Call Intervals.icu REST API directly (OpenAPI-based). Use with care.',
    parameters: {
      type: 'object',
      properties: {
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'], default: 'GET' },
        path: { type: 'string', description: 'Absolute API path like /api/v1/athlete/{id}/activities' },
        query: { type: 'object' },
        body: { type: 'object' }
      },
      required: ['path']
    },
    async execute(_id, params) {
      try {
        ensureAuth();
        const path = params.path.replaceAll('{id}', athleteId);
        const data = await callApi({ baseUrl, timeoutMs, apiKey, method: params.method || 'GET', path, query: params.query, body: params.body });
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      }
    }
  });

  api.registerTool({
    name: 'intervals_icu_list_activities',
    description: 'List athlete activities with date window support.',
    parameters: {
      type: 'object',
      properties: {
        oldest: { type: 'string', description: 'Oldest activity date (YYYY-MM-DD). Also accepts yyyymmdd and auto-converts.' },
        newest: { type: 'string', description: 'Newest activity date (YYYY-MM-DD). Also accepts yyyymmdd and auto-converts.' },
        limit: { type: 'integer' },
        fields: { type: 'string' },
        route_id: { type: 'integer' }
      },
      required: ['oldest']
    },
    async execute(_id, params) {
      try {
        ensureAuth();
        const normalizeDate = (v) => {
          if (v === undefined || v === null) return v;
          const s = String(v).trim();
          if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
          return s;
        };
        const query = {
          ...params,
          oldest: normalizeDate(params.oldest),
          newest: normalizeDate(params.newest)
        };
        const data = await callApi({
          baseUrl, timeoutMs, apiKey,
          path: `/api/v1/athlete/${athleteId}/activities`,
          query
        });
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      }
    }
  });

  api.registerTool({
    name: 'intervals_icu_get_activity',
    description: 'Get one activity by activity id.',
    parameters: {
      type: 'object',
      properties: { activityId: { type: 'integer' } },
      required: ['activityId']
    },
    async execute(_id, params) {
      try {
        ensureAuth();
        const data = await callApi({ baseUrl, timeoutMs, apiKey, path: `/api/v1/activity/${params.activityId}` });
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      }
    }
  });

  api.registerTool({
    name: 'intervals_icu_search_activities_full',
    description: 'Search athlete activities with full details.',
    parameters: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        limit: { type: 'integer' }
      },
      required: ['q']
    },
    async execute(_id, params) {
      try {
        ensureAuth();
        const data = await callApi({
          baseUrl, timeoutMs, apiKey,
          path: `/api/v1/athlete/${athleteId}/activities/search-full`,
          query: params
        });
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      }
    }
  });

  api.registerTool({
    name: 'intervals_icu_get_profile',
    description: 'Get athlete profile.',
    parameters: { type: 'object', properties: {} },
    async execute() {
      try {
        ensureAuth();
        const data = await callApi({ baseUrl, timeoutMs, apiKey, path: `/api/v1/athlete/${athleteId}/profile` });
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      }
    }
  });

  api.registerTool({
    name: 'intervals_icu_get_events',
    description: 'Get calendar events for date range.',
    parameters: {
      type: 'object',
      properties: {
        oldest: { type: 'string', description: 'YYYY-MM-DD' },
        newest: { type: 'string', description: 'YYYY-MM-DD' },
        category: { type: 'string' }
      },
      required: ['oldest', 'newest']
    },
    async execute(_id, params) {
      try {
        ensureAuth();
        const data = await callApi({
          baseUrl, timeoutMs, apiKey,
          path: `/api/v1/athlete/${athleteId}/events`,
          query: params
        });
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      }
    }
  });

  api.registerTool({
    name: 'intervals_icu_create_event',
    description: 'Create one event/workout on athlete calendar.',
    parameters: {
      type: 'object',
      properties: { event: { type: 'object' } },
      required: ['event']
    },
    async execute(_id, params) {
      try {
        ensureAuth();
        const data = await callApi({
          baseUrl, timeoutMs, apiKey,
          method: 'POST',
          path: `/api/v1/athlete/${athleteId}/events`,
          body: params.event
        });
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      }
    }
  });

  api.registerTool({
    name: 'intervals_icu_get_wellness_for_date',
    description: 'Get wellness record for date (YYYY-MM-DD).',
    parameters: {
      type: 'object',
      properties: { date: { type: 'string' } },
      required: ['date']
    },
    async execute(_id, params) {
      try {
        ensureAuth();
        const data = await callApi({ baseUrl, timeoutMs, apiKey, path: `/api/v1/athlete/${athleteId}/wellness/${params.date}` });
        return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
      } catch (error) {
        return { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true };
      }
    }
  });

  api.logger.info('[intervals-icu] Plugin registered');
}
