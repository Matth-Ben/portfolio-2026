/**
 * Référencement (SEO) : adresse du site, textes des balises <title> et
 * <meta name="description">, données structurées (JSON-LD) lues par Google.
 *
 * Site en anglais. Mots-clés visés : freelance front-end developer in Lyon,
 * WordPress expert, UI/UX, web accessibility (WCAG), web animation.
 * Chaque page a son propre titre et sa propre description : Google affiche
 * le titre (≈ 60 caractères) et la description (≈ 155 caractères) dans ses
 * résultats.
 */
import contactData from '../data/contact-data.json';
import { LANG } from './index.js';

/** Adresse du site en production (même valeur que `site` dans astro.config.mjs). */
export const SITE_URL = 'https://www.matthiasbenoit.fr';

/** Image de partage par défaut (réseaux sociaux, messageries), 1200 × 630. */
export const DEFAULT_IMAGE = '/og-image.jpg';

const NAME = 'Matthias Benoit';

export const seo = {
    locale: 'en_US',
    jobTitle: 'Freelance front-end developer',
    home: {
        title: 'Matthias Benoit · Freelance front-end developer in Lyon, France',
        description:
            'Freelance front-end developer in Lyon, France, and WordPress expert: bespoke, animated and accessible websites for agencies, cultural institutions and brands.',
    },
    about: {
        title: 'About · Freelance WordPress and front-end developer in Lyon',
        description:
            'Matthias Benoit, freelance developer in Lyon, France: front-end development, bespoke WordPress, UI/UX, web accessibility (WCAG) and GSAP and WebGL animation.',
    },
    contact: {
        title: 'Contact · Matthias Benoit, freelance web developer in Lyon',
        description:
            'A new website, a WordPress redesign, front-end integration or an accessibility audit? Get in touch with Matthias Benoit, freelance developer in Lyon, France.',
    },
    project: '{title} — {kind} | Matthias Benoit, freelance developer',
    projectFallback: '{title} | Matthias Benoit, freelance developer',
    breadcrumbHome: 'Home',
    serviceName: 'Matthias Benoit — Freelance web developer in Lyon, France',
    knowsAbout: [
        'Front-end development',
        'WordPress',
        'Web integration',
        'UI/UX design',
        'Web accessibility (WCAG)',
        'Web animation (GSAP)',
        'WebGL',
        'Web performance',
    ],
};

/** Adresse complète d'un chemin du site. */
export function absoluteUrl(path = '/') {
    return new URL(path, SITE_URL).href;
}

/** Chemin officiel d'une page, sans barre finale : "/about/" → "/about". */
export function canonicalPath(pathname = '/') {
    return pathname.replace(/(.)\/$/, '$1');
}

/** Titre d'une étude de cas : nom du projet et type (fin de la catégorie). */
export function projectTitle(project) {
    const kind = (project.category || '').split('—').pop().trim();
    return (kind ? seo.project : seo.projectFallback)
        .replace('{title}', project.title)
        .replace('{kind}', kind);
}

/** Description d'une étude de cas : accroche puis introduction, ≈ 155 caractères. */
export function projectDescription(project) {
    const text = [project.tagline, project.intro].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (text.length <= 158) return text;
    const cut = text.slice(0, 155);
    return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.—-]+$/, '')}…`;
}

/* ---------------------------------------------------------------------- */
/* Données structurées (schema.org)                                        */
/* ---------------------------------------------------------------------- */

const PERSON_ID = `${SITE_URL}/#person`;
const SERVICE_ID = `${SITE_URL}/#service`;
const WEBSITE_ID = `${SITE_URL}/#website`;

const sameAs = (contactData.contacts || []).map((contact) => contact.link).filter(Boolean);

const address = {
    '@type': 'PostalAddress',
    addressLocality: 'Lyon',
    addressRegion: 'Auvergne-Rhône-Alpes',
    addressCountry: 'FR',
};

function person() {
    return {
        '@type': 'Person',
        '@id': PERSON_ID,
        name: NAME,
        url: absoluteUrl('/'),
        jobTitle: seo.jobTitle,
        address,
        knowsAbout: seo.knowsAbout,
        sameAs,
    };
}

/** Accueil : le site, la personne et son activité de freelance. */
export function homeJsonLd() {
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebSite',
                '@id': WEBSITE_ID,
                url: absoluteUrl('/'),
                name: NAME,
                description: seo.home.description,
                inLanguage: LANG,
                publisher: { '@id': PERSON_ID },
            },
            person(),
            {
                '@type': 'ProfessionalService',
                '@id': SERVICE_ID,
                name: seo.serviceName,
                description: seo.home.description,
                url: absoluteUrl('/'),
                image: absoluteUrl(DEFAULT_IMAGE),
                address,
                areaServed: [
                    { '@type': 'City', name: 'Lyon' },
                    { '@type': 'Country', name: 'France' },
                ],
                founder: { '@id': PERSON_ID },
                knowsAbout: seo.knowsAbout,
                sameAs,
            },
        ],
    };
}

/** À propos : page de profil. */
export function aboutJsonLd(url) {
    return {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        url,
        inLanguage: LANG,
        isPartOf: { '@id': WEBSITE_ID },
        mainEntity: person(),
    };
}

/** Contact. */
export function contactJsonLd(url) {
    return {
        '@context': 'https://schema.org',
        '@type': 'ContactPage',
        url,
        inLanguage: LANG,
        isPartOf: { '@id': WEBSITE_ID },
        about: { '@id': SERVICE_ID },
    };
}

/** Étude de cas : le projet et le fil d'Ariane (Home › Projet). */
export function projectJsonLd(project, url, description) {
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'CreativeWork',
                name: project.title,
                headline: project.tagline || project.title,
                description,
                url,
                inLanguage: LANG,
                image: project.image ? absoluteUrl(project.image) : undefined,
                dateCreated: project.year || undefined,
                genre: project.category || undefined,
                keywords: (project.services || []).join(', ') || undefined,
                creator: person(),
                isPartOf: { '@id': WEBSITE_ID },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: seo.breadcrumbHome, item: absoluteUrl('/') },
                    { '@type': 'ListItem', position: 2, name: project.title, item: url },
                ],
            },
        ],
    };
}
