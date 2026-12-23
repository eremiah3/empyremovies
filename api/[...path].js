const { Readable } = require('node:stream');

module.exports = async function apiProxy(req, res) {
  const backendUrl = (process.env.API_BASE_URL || process.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

  if (!backendUrl) {
    res.status(503).json({
      error: 'API server is not configured',
      message: 'Set API_BASE_URL in Vercel to the public Express server URL.',
    });
    return;
  }

  const path = Array.isArray(req.query.path) ? req.query.path.join('/') : req.query.path || '';
  const upstreamUrl = new URL(`/api/${path}`, ensureTrailingPath(backendUrl));

  for (const [key, value] of Object.entries(req.query)) {
    if (key !== 'path' && typeof value === 'string') {
      upstreamUrl.searchParams.append(key, value);
    }
  }

  const headers = {
    accept: req.headers.accept,
    authorization: req.headers.authorization,
    'content-type': req.headers['content-type'],
    'idempotency-key': req.headers['idempotency-key'],
    'if-none-match': req.headers['if-none-match'],
  };

  Object.keys(headers).forEach((key) => {
    if (!headers[key]) delete headers[key];
  });

  try {
    const response = await fetch(upstreamUrl, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method)
        ? undefined
        : typeof req.body === 'string'
          ? req.body
          : JSON.stringify(req.body || {}),
      redirect: 'follow',
    });

    res.status(response.status);
    for (const key of ['content-type', 'content-disposition', 'cache-control', 'etag', 'location']) {
      const value = response.headers.get(key);
      if (value) res.setHeader(key, value);
    }

    if (!response.body) {
      res.end();
      return;
    }

    Readable.fromWeb(response.body).pipe(res);
  } catch (error) {
    res.status(502).json({
      error: 'Backend server unavailable',
      message: error instanceof Error ? error.message : 'Unknown proxy error',
    });
  }
};

function ensureTrailingPath(url) {
  return url.endsWith('/') ? url : `${url}/`;
}
