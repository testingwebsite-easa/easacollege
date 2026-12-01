// Resolve the API base URL reliably across local development, staging, and production
const resolveApiBaseUrl = () => {
    const envUrl = (import.meta.env.VITE_API_URL || '').trim();

    if (typeof window !== 'undefined') {
        const host = window.location.hostname;
        const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local');

        // On deployed environments (dev / staging / prod / mobile access):
        // If VITE_API_URL was baked in with localhost or was empty, never let it fail - fallback to live API!
        if (!isLocalHost) {
            if (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1')) {
                return envUrl.replace(/\/+$/, '');
            }
            return 'https://api.easacollege.com';
        }

        // On localhost:
        if (envUrl) {
            return envUrl.replace(/\/+$/, '');
        }
        return 'http://localhost:5000';
    }

    return envUrl && !envUrl.includes('localhost') ? envUrl.replace(/\/+$/, '') : 'https://api.easacollege.com';
};

const API_BASE_URL = resolveApiBaseUrl();

// Client-side cache: Memory Map + SessionStorage (for instant multi-page navigations)
const memoryCache = new Map();
const inFlightRequests = new Map();

const FRESH_TTL_MS = 2 * 60 * 1000;    // 2 minutes fresh (0ms instant return)
const STALE_TTL_MS = 10 * 60 * 1000;   // 10 minutes usable while revalidating

// Determine if a request should use the client-side caching & deduplication layer
function isCacheable(urlStr, options) {
    const method = (options?.method || 'GET').toUpperCase();
    if (method !== 'GET') return false;

    // Must be an API call to our backend
    if (!urlStr.includes('/api/')) return false;

    // Skip authentication, user management, exports, and live dynamic feeds
    if (
        urlStr.includes('/api/auth') ||
        urlStr.includes('/api/users') ||
        urlStr.includes('/api/certificates') ||
        urlStr.includes('/export') ||
        urlStr.includes('/api/job-applications') ||
        urlStr.includes('/api/admissions/export') ||
        urlStr.includes('/gallery') ||
        urlStr.includes('/events') ||
        urlStr.includes('/labs') ||
        urlStr.includes('/mou') ||
        urlStr.includes('/api/clubs-cells') ||
        urlStr.includes('/api/faculty') ||
        urlStr.includes('/api/news-events')
    ) {
        return false;
    }

    // Skip if explicit cache bypass requested
    if (options?.cache === 'no-store' || options?.cache === 'reload') return false;
    if (urlStr.includes('_t=') || urlStr.includes('noCache=true')) return false;

    // Skip authenticated requests (e.g. admin actions requiring token)
    const headers = options?.headers;
    if (headers) {
        if (headers instanceof Headers && headers.has('Authorization')) return false;
        if (typeof headers === 'object' && (headers['Authorization'] || headers['authorization'])) return false;
    }

    return true;
}

// Invalidate cache for a specific resource path (e.g., '/api/departments')
export function clearApiCache(pathPrefix) {
    if (!pathPrefix) {
        memoryCache.clear();
        try {
            sessionStorage.removeItem('__easa_api_cache__');
        } catch {
            // Storage access restricted
        }
        return;
    }

    for (const key of memoryCache.keys()) {
        if (key.includes(pathPrefix)) {
            memoryCache.delete(key);
        }
    }

    try {
        const raw = sessionStorage.getItem('__easa_api_cache__');
        if (raw) {
            const parsed = JSON.parse(raw);
            let modified = false;
            for (const k of Object.keys(parsed)) {
                if (k.includes(pathPrefix)) {
                    delete parsed[k];
                    modified = true;
                }
            }
            if (modified) {
                sessionStorage.setItem('__easa_api_cache__', JSON.stringify(parsed));
            }
        }
    } catch {
        // Storage access restricted
    }
}

// Read cache entry from memory or sessionStorage
function getCachedEntry(cacheKey) {
    const mem = memoryCache.get(cacheKey);
    if (mem) return mem;

    try {
        const raw = sessionStorage.getItem('__easa_api_cache__');
        if (raw) {
            const parsed = JSON.parse(raw);
            const entry = parsed[cacheKey];
            if (entry && (Date.now() - entry.timestamp < STALE_TTL_MS)) {
                memoryCache.set(cacheKey, entry);
                return entry;
            }
        }
    } catch {
        // Storage access restricted
    }

    return null;
}

// Save cache entry to memory and sessionStorage
function setCachedEntry(cacheKey, data) {
    const entry = {
        data,
        timestamp: Date.now()
    };
    memoryCache.set(cacheKey, entry);

    try {
        const raw = sessionStorage.getItem('__easa_api_cache__');
        const parsed = raw ? JSON.parse(raw) : {};
        parsed[cacheKey] = entry;
        sessionStorage.setItem('__easa_api_cache__', JSON.stringify(parsed));
    } catch {
        // Storage write restricted
    }
}

// Create a synthetic Response instance universally compatible across all browsers (old & new)
function createCachedResponse(data) {
    try {
        if (typeof Response === 'function') {
            const headers = (typeof Headers === 'function')
                ? new Headers({ 'Content-Type': 'application/json', 'X-EASA-Cache': 'HIT' })
                : { 'Content-Type': 'application/json', 'X-EASA-Cache': 'HIT' };
            return new Response(JSON.stringify(data), {
                status: 200,
                statusText: 'OK',
                headers
            });
        }
    } catch {
        // Fallback for older browsers / webviews where new Response() throws
    }

    // Universal duck-typed Response object compatible with all JS environments
    const jsonStr = typeof data === 'string' ? data : JSON.stringify(data);
    return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: {
            get: (name) => {
                const k = (name || '').toLowerCase();
                if (k === 'content-type') return 'application/json';
                if (k === 'x-easa-cache') return 'HIT';
                return null;
            },
            has: (name) => {
                const k = (name || '').toLowerCase();
                return k === 'content-type' || k === 'x-easa-cache';
            }
        },
        json: async () => (typeof data === 'object' && data !== null ? data : JSON.parse(jsonStr)),
        text: async () => jsonStr,
        clone: function () { return this; }
    };
}

// Preload/prefetch an API endpoint into cache in advance
export function preloadApi(url) {
    if (typeof window === 'undefined') return;
    const fullUrl = url.startsWith('http') ? url : `${API_BASE_URL}${url}`;
    fetch(fullUrl).catch(() => { });
}

// Enhanced fetch wrapper with caching, SWR, request deduplication & format safety
export async function apiFetch(input, init) {
    const urlStr = typeof input === 'string' ? input : (input?.url || '');
    const method = (init?.method || 'GET').toUpperCase();

    // If this is a mutation (POST, PUT, DELETE, PATCH), invalidate related cache
    if (method !== 'GET' && urlStr.includes('/api/')) {
        const apiPath = urlStr.split('?')[0].replace(API_BASE_URL, '');
        const baseEndpoint = apiPath.split('/').slice(0, 3).join('/'); // e.g. /api/departments
        clearApiCache(baseEndpoint);
        if (
            baseEndpoint === '/api/gallery-events' ||
            baseEndpoint === '/api/gallery-images' ||
            baseEndpoint === '/api/news-events' ||
            baseEndpoint === '/api/department-labs' ||
            baseEndpoint === '/api/faculty'
        ) {
            clearApiCache('/api/departments');
        }
        return originalFetch(input, init);
    }

    // Check if eligible for client caching
    if (!isCacheable(urlStr, init)) {
        return originalFetch(input, init);
    }

    const cacheKey = urlStr;
    const cached = getCachedEntry(cacheKey);
    const now = Date.now();

    // If cached and fresh (< 2 mins), return immediately (0ms)
    if (cached && (now - cached.timestamp < FRESH_TTL_MS)) {
        return createCachedResponse(cached.data);
    }

    // Deduplicate in-flight requests (share promise across simultaneous component mounts)
    if (inFlightRequests.has(cacheKey)) {
        try {
            const data = await inFlightRequests.get(cacheKey);
            return createCachedResponse(data);
        } catch {
            // In case the shared request failed, fall through to fresh fetch
        }
    }

    // If cached but slightly stale (2 - 10 mins), serve stale immediately and revalidate in background (SWR)
    if (cached && (now - cached.timestamp < STALE_TTL_MS)) {
        // Trigger background revalidation
        originalFetch(input, init)
            .then(res => {
                if (!res.ok) return null;
                const ct = res.headers?.get ? res.headers.get('content-type') : '';
                if (ct && !ct.includes('application/json') && !ct.includes('text/plain')) return null;
                return res.clone().json();
            })
            .then(freshData => {
                if (freshData) setCachedEntry(cacheKey, freshData);
            })
            .catch(() => { });
        // Return stale instantly for zero-wait UI
        return createCachedResponse(cached.data);
    }

    // Cold fetch: execute network request with deduplication
    const fetchPromise = (async () => {
        try {
            const response = await originalFetch(input, init);
            if (response.ok) {
                // Ensure response is actually JSON before parsing (prevent Vercel HTML rewrite crash)
                const contentType = response.headers?.get ? response.headers.get('content-type') : '';
                if (contentType && !contentType.includes('application/json') && !contentType.includes('text/plain')) {
                    if (cached) return cached.data;
                    return null;
                }
                const clone = response.clone();
                const data = await clone.json();
                setCachedEntry(cacheKey, data);
                return data;
            }
            return null;
        } catch (err) {
            // If network fails (e.g. offline, timeout, cold start), fallback to any stale cache
            if (cached) {
                return cached.data;
            }
            throw err;
        } finally {
            inFlightRequests.delete(cacheKey);
        }
    })();

    inFlightRequests.set(cacheKey, fetchPromise);

    try {
        const data = await fetchPromise;
        if (data !== null) {
            return createCachedResponse(data);
        }
        return originalFetch(input, init);
    } catch (err) {
        if (cached) {
            return createCachedResponse(cached.data);
        }
        throw err;
    }
}

// Preserve original window.fetch and seamlessly intercept calls
const originalFetch = (typeof window !== 'undefined' && window.fetch)
    ? window.fetch.bind(window)
    : fetch;

if (typeof window !== 'undefined' && !window.__easa_fetch_optimized__) {
    window.__easa_fetch_optimized__ = true;
    window.fetch = function (input, init) {
        const urlStr = typeof input === 'string' ? input : (input?.url || '');
        // Intercept calls targeting our API
        if (urlStr.includes('/api/')) {
            let normalizedInput = input;
            if (typeof input === 'string') {
                if (input.startsWith('/api/')) {
                    normalizedInput = `${API_BASE_URL}${input}`;
                } else if (input.includes('localhost:5000/api/')) {
                    normalizedInput = input.replace(/http:\/\/localhost:5000/, API_BASE_URL);
                }
            }
            return apiFetch(normalizedInput, init);
        }
        return originalFetch(input, init);
    };

    // Pre-warm backend dyno on load (Render spins down after idle; this wakes it up early)
    if (API_BASE_URL && API_BASE_URL.startsWith('http')) {
        setTimeout(() => {
            try {
                originalFetch(`${API_BASE_URL}/api/health`, { cache: 'no-store' }).catch(() => { });
            } catch {
                // Ignore background pre-warm errors
            }
        }, 80);
    }
}

export { API_BASE_URL };
export default API_BASE_URL;
