# Host Security Headers Reference (nginx)

OpenPDF Studio ships its page `Content-Security-Policy` inside `index.html` and
`public/hilfe.html`. Two security controls cannot live in a `<meta>` element and
must be added by the static host:

1. `frame-ancestors 'none'` on HTML responses (clickjacking protection).
2. A response `Content-Security-Policy` on both worker scripts
   (`/ocr/engine/worker.min.js` and `/assets/pdf.worker*.mjs`), because a Web
   Worker does not inherit the meta CSP of its parent page.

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

    # A version in the Server header tells a reader which flaws to try (#174).
    server_tokens off;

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

    # The rest of the OCR engine and its languages carry no hash in their
    # names: a new build changes them under the same name. A browser keeps
    # them for a day at most, the way it keeps the worker, and never as
    # immutable (#174) - a rule for "static assets" that catches them would
    # run an old engine against a new page.
    location ^~ /ocr/ {
        include /etc/nginx/snippets/openpdf-security-headers.conf;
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
    # so the pdf.js worker's CSP must live here too, otherwise
    # `/assets/pdf.worker*.mjs` is served without its worker CSP (#79).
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

It fails if HSTS, `X-Content-Type-Options`, `Referrer-Policy`, the page
`frame-ancestors 'none'` CSP, either worker script CSP, `Cache-Control`, or the
HTTP-to-HTTPS redirect is missing. It fails as well when the `Server` header
names a version, or when a file under `/ocr/` - the engine, its two WebAssembly
cores and the two languages, every file the tree carries there - is answered
with more than a day of caching or as `immutable`.
