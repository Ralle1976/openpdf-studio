# Host Security Headers Reference (nginx)

OpenPDF Studio ships its page `Content-Security-Policy` inside `index.html` and
`public/hilfe.html`. Two security controls cannot live in a `<meta>` element and
must be added by the static host:

1. `frame-ancestors 'none'` on HTML responses (clickjacking protection).
2. A response `Content-Security-Policy` on every worker script —
   `/ocr/engine/worker.min.js`, `/assets/pdf.worker*.mjs` and
   `/assets/ocrCrop.worker-*.js` — because a Web Worker does not inherit the
   meta CSP of its parent page. The last is the studio's own, the one that
   cuts the picture out of a page before the proof reads it; it lies under
   `/assets/`, so the block that serves `/assets/` carries its CSP.

The shared snippet below adds `Strict-Transport-Security`,
`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and
`Cross-Origin-Opener-Policy`; the smoke asserts each of them on the page.

The page response header must carry **only directives that intersect cleanly
with the meta CSP** (for example `frame-ancestors 'none'; upgrade-insecure-requests`).
Repeating a full policy without `'wasm-unsafe-eval'` blocks both PDF engines.

## Shared headers snippet (`/etc/nginx/snippets/openpdf-security-headers.conf`)

Because nginx `add_header` inside a `location` block replaces inherited
`server`-level `add_header` directives, put the shared headers in one snippet
and `include` it in every `location` block that sets `add_header`:

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "no-referrer" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
```

## Server blocks

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name openpdf.ralle1976.cloud;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name openpdf.ralle1976.cloud;

    root /var/www/openpdf-studio;
    index index.html;

    include /etc/nginx/snippets/openpdf-security-headers.conf;
    add_header Content-Security-Policy "frame-ancestors 'none'; upgrade-insecure-requests" always;

    # Keep HTML entries fresh so clients always pick up the latest bundle.
    location = / {
        include /etc/nginx/snippets/openpdf-security-headers.conf;
        add_header Content-Security-Policy "frame-ancestors 'none'; upgrade-insecure-requests" always;
        add_header Cache-Control "no-cache" always;
        try_files /index.html =404;
    }

    location = /index.html {
        include /etc/nginx/snippets/openpdf-security-headers.conf;
        add_header Content-Security-Policy "frame-ancestors 'none'; upgrade-insecure-requests" always;
        add_header Cache-Control "no-cache" always;
    }

    location = /hilfe.html {
        include /etc/nginx/snippets/openpdf-security-headers.conf;
        add_header Content-Security-Policy "frame-ancestors 'none'; upgrade-insecure-requests" always;
        add_header Cache-Control "no-cache" always;
    }

    # Worker scripts require their own response CSP (including 'wasm-unsafe-eval').
    location = /ocr/engine/worker.min.js {
        include /etc/nginx/snippets/openpdf-security-headers.conf;
        add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'" always;
        add_header Cache-Control "public, max-age=86400" always;
    }

    location ~ ^/assets/pdf\.worker.*\.m?js$ {
        include /etc/nginx/snippets/openpdf-security-headers.conf;
        add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'" always;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
    }

    # Content-hashed static assets are immutable.
    #
    # NOTE: `location ^~ /assets/` wins over the regex worker location above,
    # so the CSP of both workers under /assets/ must live here too, otherwise
    # `/assets/pdf.worker*.mjs` and `/assets/ocrCrop.worker-*.js` are served
    # without their worker CSP (#79, #150).
    location ^~ /assets/ {
        include /etc/nginx/snippets/openpdf-security-headers.conf;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        add_header Content-Security-Policy "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'" always;
        add_header X-Content-Type-Options "nosniff" always;
    }

    # Crawler files are served directly, never via SPA fallback.
    location = /robots.txt {
        try_files $uri =404;
    }

    location = /sitemap.xml {
        try_files $uri =404;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

## Verification

Run the read-only live smoke script against the deployed origin (GET and HEAD
requests only):

```bash
npm run live:smoke -- https://openpdf.ralle1976.cloud/ --expect-this-build
```

It fails if HSTS, `X-Content-Type-Options`, `Referrer-Policy`,
`Permissions-Policy`, `Cross-Origin-Opener-Policy`, the page
`frame-ancestors 'none'` CSP, the CSP of a worker script, `Cache-Control`, or
the HTTP-to-HTTPS redirect is missing. Every worker script the bundle names is
asked: the paths are read out of the bundles of the page, so a worker a build
adds is checked without the script being told.
