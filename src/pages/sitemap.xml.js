/**
 * Plan du site pour les moteurs de recherche : /sitemap.xml
 * Toutes les pages, en français et en anglais, avec le lien entre les deux
 * versions de chaque page (hreflang). L'ancienne page /projects en est exclue.
 */
import { getProjects } from '../i18n/content.js';
import { LOCALES, localizePath } from '../i18n/index.js';
import { absoluteUrl } from '../i18n/seo.js';

export function GET() {
    const pages = [
        { path: '/', priority: '1.0' },
        { path: '/about', priority: '0.8' },
        { path: '/contact', priority: '0.7' },
        ...getProjects('fr').map((project) => ({ path: `/${project.slug}`, priority: '0.6' })),
    ];

    const urls = pages.flatMap(({ path, priority }) => {
        const versions = LOCALES.map((lang) => ({ lang, href: absoluteUrl(localizePath(path, lang)) }));
        const links = [
            ...versions.map((v) => `    <xhtml:link rel="alternate" hreflang="${v.lang}" href="${v.href}"/>`),
            `    <xhtml:link rel="alternate" hreflang="x-default" href="${versions[0].href}"/>`,
        ].join('\n');
        return versions.map(
            (v) => `  <url>\n    <loc>${v.href}</loc>\n${links}\n    <priority>${priority}</priority>\n  </url>`,
        );
    });

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;

    return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
