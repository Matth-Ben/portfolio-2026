/**
 * Keystatic : interface d'édition des contenus, sur /keystatic (en développement).
 *
 * Mode "local" : les formulaires modifient directement les fichiers JSON du
 * projet (src/data). On relit le résultat dans le site, puis on commite et
 * on pousse ; Vercel redéploie.
 *
 * Organisation des contenus (en anglais, la langue du site) :
 *   Projets             src/data/projects/<projet>.json     une fiche par projet
 *   Slider de l'accueil src/data/home-data.json             ordre et image des projets
 *   À propos, Contact   src/data/about-data.json, contact-data.json
 *
 * L'interface de Keystatic reste en français ; les textes saisis sont ceux
 * affichés sur le site, en anglais.
 */
import { config, collection, singleton, fields } from '@keystatic/core';
import { mediaField } from './keystatic/media-field.ts';
import { colorField } from './keystatic/color-field.ts';

/**
 * Images seules (image principale, slider de l'accueil) : chemin dans
 * public/images, avec téléversement (voir keystatic/media-field.ts).
 */
const image = (label: string) => mediaField(label, { video: false });

const alt = () => fields.text({ label: 'Description (texte alternatif)' });

/** Lecture d'une vidéo : sans effet sur une image. */
const playback = () =>
    fields.select({
        label: 'Si c’est une vidéo',
        options: [
            { label: 'Lecture automatique, en boucle, sans son', value: 'auto' },
            { label: 'Lecture au clic, avec les contrôles', value: 'click' },
        ],
        defaultValue: 'auto',
    });

/**
 * Média d'un bloc : image ou vidéo (mp4, webm), texte alternatif et mode de
 * lecture. Rendu : src/components/CaseMedia.astro.
 */
const media = (label: string, { optional = false } = {}) =>
    fields.object(
        { src: mediaField('Image ou vidéo', { optional }), alt: alt(), playback: playback() },
        { label, layout: MEDIA_LAYOUT },
    );

/**
 * Visuel des fiches projet : image, ou vidéo toujours en boucle et sans son
 * (pas de choix de lecture).
 */
const visualFields = ({ optional = false } = {}) => ({ src: mediaField('Image ou vidéo (en boucle, sans son)', { optional }), alt: alt() });
const visual = (label: string, { optional = false } = {}) => fields.object(visualFields({ optional }), { label, layout: [12, 12] });

/** Champs d'un média, à plat (pour les blocs qui n'ont qu'un média). */
const mediaFields = (label = 'Image ou vidéo') => ({ src: mediaField(label), alt: alt(), playback: playback() });

/**
 * Référencement d'une page : ce que Google et les réseaux sociaux affichent
 * (balise <title>, meta description, image de partage), indépendamment des
 * textes visibles sur la page. Un champ vide reprend la valeur par défaut
 * (src/i18n/seo.js).
 */
const seoFields = (fallback: { title: string; description: string; image: string }) =>
    fields.object(
        {
            title: fields.text({
                label: 'Meta title',
                description: `Titre dans Google et dans l’onglet, ≈ 60 caractères (au-delà, Google le coupe). Vide : ${fallback.title}.`,
            }),
            description: fields.text({
                label: 'Meta description',
                multiline: true,
                description: `Texte sous le titre dans Google, ≈ 155 caractères. Vide : ${fallback.description}.`,
            }),
            image: mediaField('Image de partage (réseaux sociaux, messageries)', {
                video: false,
                optional: true,
                description: `Facultative, idéalement 1200 × 630. Vide : ${fallback.image}.`,
            }),
            imageAlt: fields.text({ label: 'Description de l’image de partage (texte alternatif)' }),
        },
        { label: 'Référencement (SEO)', layout: [12, 12, 8, 4] },
    );

const PAGE_SEO = {
    title: 'titre par défaut du site',
    description: 'description par défaut du site',
    image: 'image par défaut du site (/og-image.jpg)',
};
const PROJECT_SEO = {
    title: 'nom du projet et type (fin de la catégorie)',
    description: 'accroche puis début de l’introduction',
    image: 'image principale du projet',
};

/** Grille (12 colonnes) : le fichier sur toute la largeur, puis description et lecture côte à côte. */
const MEDIA_LAYOUT = [12, 8, 4];
const mediaObject = (label?: string) => fields.object(mediaFields(label), { layout: MEDIA_LAYOUT });

const mediaLabel = (src: string) => src.split('/').pop() || 'Média';

const shorten = (text: string, length = 50) => (text.length > length ? `${text.slice(0, length)}…` : text);

/**
 * Corps d'une étude de cas : blocs au choix, affichés dans l'ordre de la liste
 * (rendu : src/components/CaseBlocks.astro). Les chapitres se numérotent seuls.
 */
const blocks = fields.blocks(
    {
        duo: {
            label: 'Deux visuels côte à côte',
            itemLabel: (props) => `Deux visuels — ${mediaLabel(props.fields.left.fields.src.value)} + ${mediaLabel(props.fields.right.fields.src.value)}`,
            schema: fields.object({
                layout: fields.select({
                    label: 'Disposition',
                    options: [
                        { label: 'Décalés : petit à gauche, grand à droite', value: 'staggered' },
                        { label: 'Même taille', value: 'equal' },
                    ],
                    defaultValue: 'staggered',
                }),
                left: visual('À gauche', { optional: true }),
                right: visual('À droite', { optional: true }),
            }),
        },
        wide: {
            label: 'Grand visuel, calé à gauche (3/4 de la largeur)',
            itemLabel: (props) => `Grand visuel — ${mediaLabel(props.fields.src.value)}`,
            schema: fields.object(visualFields(), { layout: [12, 12] }),
        },
        chapter: {
            label: 'Chapitre (titre + texte)',
            itemLabel: (props) => `Chapitre — ${props.fields.title.value || 'sans titre'}`,
            schema: fields.object({
                title: fields.text({ label: 'Titre', description: 'Ex. : Context. Le numéro (01, 02…) est ajouté automatiquement.' }),
                text: fields.array(fields.text({ label: 'Paragraphe', multiline: true }), {
                    label: 'Paragraphes',
                    itemLabel: (props) => shorten(props.value) || 'Paragraphe',
                }),
            }),
        },
        lead: {
            label: 'Grand paragraphe',
            itemLabel: (props) => `Grand paragraphe — ${shorten(props.fields.text.value)}`,
            schema: fields.object({ text: fields.text({ label: 'Texte', multiline: true }) }),
        },
        quote: {
            label: 'Phrase-clé (très grand)',
            itemLabel: (props) => `Phrase-clé — ${shorten(props.fields.text.value)}`,
            schema: fields.object({ text: fields.text({ label: 'Phrase' }) }),
        },
        browser: {
            label: 'Capture desktop (fenêtre de navigateur)',
            itemLabel: (props) => `Capture desktop — ${mediaLabel(props.fields.src.value)}`,
            schema: mediaObject('Capture (image ou vidéo)'),
        },
        mobiles: {
            label: 'Écrans mobiles (+ photo)',
            itemLabel: (props) => `Écrans mobiles — ${props.fields.screens.elements.length} écran(s)`,
            schema: fields.object({
                screens: fields.array(mediaObject('Écran (image ou vidéo)'), {
                    label: 'Écrans (1 à 3)',
                    validation: { length: { min: 1, max: 3 } },
                    itemLabel: (props) => mediaLabel(props.fields.src.value),
                }),
                photo: media('Photo ou vidéo à côté (facultative)', { optional: true }),
            }),
        },
        split: {
            label: 'Capture large + photo',
            itemLabel: (props) => `Capture + photo — ${mediaLabel(props.fields.screen.fields.src.value)}`,
            schema: fields.object({
                screen: media('Capture (2/3 de la largeur)'),
                photo: media('Photo ou vidéo (1/3, facultative)', { optional: true }),
            }),
        },
        image: {
            label: 'Image ou vidéo pleine largeur',
            itemLabel: (props) => `Pleine largeur — ${mediaLabel(props.fields.src.value)}`,
            schema: fields.object(
                { ...mediaFields(), caption: fields.text({ label: 'Légende (facultative)' }) },
                { layout: [...MEDIA_LAYOUT, 12] },
            ),
        },
        embed: {
            label: 'Vidéo YouTube / Vimeo',
            itemLabel: (props) => `Vidéo en ligne — ${props.fields.title.value || props.fields.url.value}`,
            schema: fields.object({
                url: fields.url({
                    label: 'Lien de la vidéo',
                    description: 'Ex. : https://www.youtube.com/watch?v=… ou https://vimeo.com/…',
                    validation: { isRequired: true },
                }),
                title: fields.text({ label: 'Titre de la vidéo (pour l’accessibilité)' }),
                playback: fields.select({
                    label: 'Lecture',
                    options: [
                        { label: 'Automatique, en boucle, sans son (vidéo d’ambiance)', value: 'auto' },
                        { label: 'Au clic, avec le lecteur', value: 'click' },
                    ],
                    defaultValue: 'click',
                }),
                caption: fields.text({ label: 'Légende (facultative)' }),
            }, { layout: [12, 7, 5, 12] }),
        },
        gallery: {
            label: 'Galerie (jusqu’à 3 médias par ligne)',
            itemLabel: (props) => `Galerie — ${props.fields.images.elements.length} média(s)`,
            schema: fields.object({
                images: fields.array(mediaObject(), {
                    label: 'Images ou vidéos',
                    validation: { length: { min: 1 } },
                    itemLabel: (props) => mediaLabel(props.fields.src.value),
                }),
            }),
        },
    },
    {
        label: 'Contenu de la page',
        description: 'Ajoute, déplace ou supprime des blocs : la page les affiche dans cet ordre, entre l’introduction et la techno.',
    },
);

export default config({
    storage: { kind: 'local' },
    locale: 'fr-FR',

    ui: {
        brand: { name: 'Portfolio — Matthias Benoit' },
        navigation: {
            Projets: ['projects'],
            Pages: ['home', 'about', 'contact'],
        },
    },

    collections: {
        projects: collection({
            label: 'Projets',
            path: 'src/data/projects/*',
            format: { data: 'json' },
            slugField: 'title',
            columns: ['title', 'category', 'year'],
            previewUrl: '/{slug}',
            schema: {
                title: fields.slug({
                    name: { label: 'Titre' },
                    slug: { label: 'Identifiant (URL)', description: 'Ex. : theatre-chaillot → /theatre-chaillot' },
                }),
                tagline: fields.text({ label: 'Accroche' }),
                category: fields.text({ label: 'Catégorie', description: 'Ex. : Culture — National theatre' }),
                year: fields.text({ label: 'Année' }),
                url: fields.url({ label: 'Site en ligne' }),
                agency: fields.object(
                    {
                        name: fields.text({ label: 'Nom' }),
                        url: fields.url({ label: 'Site' }),
                    },
                    { label: 'Agence', layout: [6, 6] },
                ),
                client: fields.text({ label: 'Client' }),
                role: fields.text({ label: 'Rôle' }),
                services: fields.array(fields.text({ label: 'Service' }), {
                    label: 'Services',
                    itemLabel: (props) => props.value,
                }),
                image: mediaField('Image principale', {
                    video: false,
                    description: 'Image de partage (réseaux sociaux) ; sert aussi de visuel principal si le fond ci-dessous est vide.',
                }),
                imageAlt: fields.text({ label: 'Description de l’image principale (texte alternatif)' }),
                cover: fields.object(
                    {
                        background: visual('Fond', { optional: true }),
                        mockup: visual('Capture du site, posée au centre (format 16:10)', { optional: true }),
                    },
                    { label: 'Visuel principal de la fiche' },
                ),
                introLead: fields.text({ label: 'Introduction : début (en gris)', multiline: true }),
                intro: fields.text({ label: 'Introduction : suite (en noir)', multiline: true }),
                techno: fields.array(fields.text({ label: 'Technologie' }), {
                    label: 'Techno',
                    itemLabel: (props) => props.value,
                }),
                blocks,
                theme: fields.object(
                    {
                        background: colorField('Couleur d’accent (fond)'),
                        foreground: colorField('Texte sur l’accent'),
                    },
                    { label: 'Couleurs de la page', layout: [6, 6] },
                ),
                seo: seoFields(PROJECT_SEO),
            },
        }),
    },

    singletons: {
        home: singleton({
            label: 'Accueil (slider)',
            path: 'src/data/home-data',
            previewUrl: '/',
            format: { data: 'json' },
            schema: {
                projects: fields.array(
                    fields.object(
                        {
                            title: fields.text({ label: 'Titre affiché' }),
                            slug: fields.relationship({ label: 'Projet', collection: 'projects', validation: { isRequired: true } }),
                            image: image('Image du slide'),
                        },
                        { layout: [6, 6, 12] },
                    ),
                    {
                        label: 'Projets du slider (dans l’ordre)',
                        description: 'Cet ordre sert aussi à la numérotation et au « Projet suivant ».',
                        itemLabel: (props) => props.fields.title.value || 'Projet',
                    },
                ),
                seo: seoFields(PAGE_SEO),
            },
        }),

        about: singleton({
            label: 'À propos',
            path: 'src/data/about-data',
            previewUrl: '/about',
            format: { data: 'json' },
            schema: {
                // Texte alternatif de la photo : src/i18n/ui.js
                photo: mediaField('Photo (portrait à côté du titre)', { video: false, optional: true }),
                hero: fields.object({
                    title: fields.text({ label: 'Titre', description: 'Retour à la ligne : </br>' }),
                    description: fields.text({ label: 'Présentation (sous le titre)', multiline: true }),
                }),
                skills: fields.array(fields.text({ label: 'Compétence' }), {
                    label: 'Compétences (bas de page)',
                    itemLabel: (props) => props.value,
                }),
                seo: seoFields(PAGE_SEO),
            },
        }),

        contact: singleton({
            label: 'Contact',
            path: 'src/data/contact-data',
            previewUrl: '/contact',
            format: { data: 'json' },
            schema: {
                email: fields.text({ label: 'Adresse e-mail' }),
                contacts: fields.array(
                    fields.object(
                        {
                            label: fields.text({ label: 'Libellé' }),
                            link: fields.url({ label: 'Lien' }),
                        },
                        { layout: [4, 8] },
                    ),
                    { label: 'Réseaux', itemLabel: (props) => props.fields.label.value || 'Lien' },
                ),
                hero: fields.object({
                    title: fields.text({ label: 'Titre', description: 'Retour à la ligne : </br>' }),
                }),
                mail: fields.object(
                    {
                        subject: fields.text({ label: 'Objet' }),
                        body: fields.text({ label: 'Message', multiline: true }),
                    },
                    { label: 'E-mail prérempli' },
                ),
                seo: seoFields(PAGE_SEO),
            },
        }),
    },
});
