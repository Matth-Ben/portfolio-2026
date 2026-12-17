/**
 * Référencement (SEO) : adresse du site, textes des balises <title> et
 * <meta name="description">, données structurées (JSON-LD) lues par Google.
 *
 * Mots-clés visés : développeur freelance à Lyon, développeur front-end,
 * expert WordPress, UI/UX, accessibilité (RGAA, WCAG), animations web.
 * Chaque page a son propre titre et sa propre description : Google affiche
 * le titre (≈ 60 caractères) et la description (≈ 155 caractères) dans ses
 * résultats.
 */
import contactData from '../data/contact-data.json';
import { LOCALES, localizePath, stripLocale } from './index.js';

/** Adresse du site en production (même valeur que `site` dans astro.config.mjs). */
export const SITE_URL = 'https://www.matthiasbenoit.fr';

/** Image de partage par défaut (réseaux sociaux, messageries), 1200 × 630. */
export const DEFAULT_IMAGE = '/og-image.jpg';

const NAME = 'Matthias Benoit';

export const seo = {
    fr: {
        locale: 'fr_FR',
        jobTitle: 'Développeur front-end freelance',
        home: {
            title: 'Matthias Benoit · Développeur front-end freelance à Lyon',
            description:
                'Développeur front-end freelance à Lyon et expert WordPress : sites sur-mesure, animés et accessibles (RGAA) pour agences, institutions culturelles et marques.',
        },
        about: {
            title: 'À propos · Développeur WordPress et front-end freelance à Lyon',
            description:
                'Matthias Benoit, développeur freelance à Lyon : intégration front-end, WordPress sur-mesure, UI/UX, accessibilité (RGAA, WCAG) et animations web GSAP et WebGL.',
        },
        contact: {
            title: 'Contact · Matthias Benoit, développeur web freelance à Lyon',
            description:
                'Un site à créer, une refonte WordPress, une intégration front-end ou un audit d’accessibilité ? Contactez Matthias Benoit, développeur freelance à Lyon.',
        },
        // {title} : nom du projet, {kind} : type de projet (ex. « Salle de concerts »)
        project: '{title} — {kind} | Matthias Benoit, développeur freelance',
        projectFallback: '{title} | Matthias Benoit, développeur freelance',
        breadcrumbHome: 'Accueil',
        serviceName: 'Matthias Benoit — Développeur web freelance à Lyon',
        knowsAbout: [
            'Développement front-end',
            'WordPress',
            'Intégration web',
            'UI/UX design',
            'Accessibilité numérique (RGAA, WCAG)',
            'Animations web (GSAP)',
            'WebGL',
            'Performance web',
        ],
    },
    en: {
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
    },
};

/** Textes SEO d'une langue (repli sur le français). */
export function getSeo(lang) {
    return seo[lang] || seo.fr;
}

/** Adresse complète d'un chemin du site. */
export function absoluteUrl(path = '/') {
    return new URL(path, SITE_URL).href;
}

/** Chemin d'une page sans préfixe de langue ni barre finale : "/en/about/" → "/about". */
export function basePath(pathname = '/') {
    return stripLocale(pathname).replace(/(.)\/$/, '$1');
}

/** Versions linguistiques d'une page, pour les balises hreflang et le sitemap. */
export function alternates(pathname) {
    const base = basePath(pathname);
    return LOCALES.map((lang) => ({ lang, href: absoluteUrl(localizePath(base, lang)) }));
}

/** Titre d'une étude de cas : nom du projet et type (fin de la catégorie). */
export function projectTitle(project, lang) {
    const s = getSeo(lang);
    const kind = (project.category || '').split('—').pop().trim();
    return (kind ? s.project : s.projectFallback)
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

function person(lang) {
    const s = getSeo(lang);
    return {
        '@type': 'Person',
        '@id': PERSON_ID,
        name: NAME,
        url: absoluteUrl(localizePath('/', lang)),
        jobTitle: s.jobTitle,
        address,
        knowsAbout: s.knowsAbout,
        sameAs,
    };
}

/** Accueil : le site, la personne et son activité de freelance. */
export function homeJsonLd(lang) {
    const s = getSeo(lang);
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebSite',
                '@id': WEBSITE_ID,
                url: absoluteUrl('/'),
                name: NAME,
                description: s.home.description,
                inLanguage: LOCALES,
                publisher: { '@id': PERSON_ID },
            },
            person(lang),
            {
                '@type': 'ProfessionalService',
                '@id': SERVICE_ID,
                name: s.serviceName,
                description: s.home.description,
                url: absoluteUrl(localizePath('/', lang)),
                image: absoluteUrl(DEFAULT_IMAGE),
                address,
                areaServed: [
                    { '@type': 'City', name: 'Lyon' },
                    { '@type': 'Country', name: 'France' },
                ],
                founder: { '@id': PERSON_ID },
                knowsAbout: s.knowsAbout,
                sameAs,
            },
        ],
    };
}

/** À propos : page de profil. */
export function aboutJsonLd(lang, url) {
    return {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        url,
        inLanguage: lang,
        isPartOf: { '@id': WEBSITE_ID },
        mainEntity: person(lang),
    };
}

/** Contact. */
export function contactJsonLd(lang, url) {
    return {
        '@context': 'https://schema.org',
        '@type': 'ContactPage',
        url,
        inLanguage: lang,
        isPartOf: { '@id': WEBSITE_ID },
        about: { '@id': SERVICE_ID },
    };
}

/** Étude de cas : le projet et le fil d'Ariane (Accueil › Projet). */
export function projectJsonLd(project, lang, url, description) {
    const s = getSeo(lang);
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'CreativeWork',
                name: project.title,
                headline: project.tagline || project.title,
                description,
                url,
                inLanguage: lang,
                image: project.image ? absoluteUrl(project.image) : undefined,
                dateCreated: project.year || undefined,
                genre: project.category || undefined,
                keywords: (project.services || []).join(', ') || undefined,
                creator: person(lang),
                isPartOf: { '@id': WEBSITE_ID },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: s.breadcrumbHome, item: absoluteUrl(localizePath('/', lang)) },
                    { '@type': 'ListItem', position: 2, name: project.title, item: url },
                ],
            },
        ],
    };
}
