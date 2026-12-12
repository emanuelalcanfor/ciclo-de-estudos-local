async function requestJson(path, body) {
  const result = await fetch(path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    ...(body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const data = await result.json().catch(() => ({}));
  if (!result.ok) throw Object.assign(new Error(data.message || 'Serviço temporariamente indisponível.'), {
    status: result.status, retryAfter: data.retryAfter,
  });
  return data;
}
