/**
 * Plan du site pour les moteurs de recherche : /sitemap.xml
 * Toutes les pages (en anglais, à la racine). L'ancienne page /projects en
 * est exclue.
 */
import { getProjects } from '../i18n/content.js';
import { absoluteUrl } from '../i18n/seo.js';

export function GET() {
    const pages = [
        { path: '/', priority: '1.0' },
        { path: '/about', priority: '0.8' },
        { path: '/contact', priority: '0.7' },
        ...getProjects().map((project) => ({ path: `/${project.slug}`, priority: '0.6' })),
    ];

    const urls = pages.map(
        ({ path, priority }) => `  <url>\n    <loc>${absoluteUrl(path)}</loc>\n    <priority>${priority}</priority>\n  </url>`,
    );

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;

    return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
