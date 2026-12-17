/**
 * Consignes pour les robots d'indexation : /robots.txt
 * Tout le site est ouvert ; le back-office (Keystatic) n'existe qu'en local.
 */
import { absoluteUrl } from '../i18n/seo.js';

export function GET() {
    const body = `User-agent: *
Allow: /
Disallow: /keystatic

Sitemap: ${absoluteUrl('/sitemap.xml')}
`;
    return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
