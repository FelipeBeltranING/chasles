// La política de seguridad de contenido (CSP) del sitio, compartida por scripts/site-security.mjs
// (las páginas escritas a mano) y scripts/api-docs.mjs (la referencia generada).
//
// GitHub Pages no deja poner cabeceras, así que la política va en un <meta> justo después del
// charset: el navegador solo la aplica a lo que viene detrás. En un <meta> no valen
// frame-ancestors ni report-uri.

/**
 * La política de una página. `scriptHashes` son los hashes ('sha256-…') de sus scripts en línea;
 * sin scripts de módulo ni en línea, la página no ejecuta JavaScript.
 */
export function contentSecurityPolicy({ modules = false, scriptHashes = [] } = {}) {
  const scripts =
    modules || scriptHashes.length
      ? ["'self'", 'https://cdn.jsdelivr.net', ...scriptHashes.map((h) => `'${h}'`)]
      : ["'none'"];
  return [
    "default-src 'self'",
    `script-src ${scripts.join(' ')}`,
    "style-src 'self' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}

/** La etiqueta <meta> con la política, sangrada como el resto del <head>. */
export const cspMeta = (policy) =>
  `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
