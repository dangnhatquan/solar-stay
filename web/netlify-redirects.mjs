// Netlify forwards /api to API_URL, so the browser only ever talks to one site.
// Calling the api directly would need cross-site cookies, which Safari on iPhone blocks.
import { writeFileSync } from 'node:fs';

const url = URL.parse(process.env.API_URL ?? '');
if (url?.protocol !== 'https:') {
  console.error('Thiếu API_URL, hoặc không bắt đầu bằng https://. Ví dụ: https://abc.trycloudflare.com');
  process.exit(1);
}
writeFileSync('dist/_redirects', `/api/* ${url.origin}/api/:splat 200!\n/* /index.html 200\n`);
