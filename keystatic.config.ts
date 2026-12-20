/**
 * Keystatic : interface d'édition des contenus, sur /keystatic (en développement).
 *
 * Mode "local" : les formulaires modifient directement les fichiers JSON du
 * projet (src/data). On relit le résultat dans le site, puis on commite et
 * on pousse ; Vercel redéploie.
 *
 * Organisation des contenus :
 *   Projets (FR)        src/data/projects/<projet>.json     contenu de référence
 *   Projets (EN)        src/data/projects/en/<projet>.json  traduction : textes seulement
 *   Slider de l'accueil src/data/home-data.json             ordre et image des projets
 *   À propos, Contact   src/data/about-data.json, contact-data.json (FR + EN)
 */
import { config, collection, singleton, fields } from '@keystatic/core';
import { mediaField } from './keystatic/media-field.ts';
import { colorField } from './keystatic/color-field.ts';

/** Textes d'une traduction : mêmes éléments, dans le même ordre que le français. */
const SAME_ORDER = 'Autant d’éléments que dans la version française, dans le même ordre (laisser vide pour garder le français).';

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

/** Champs d'un média, à plat (pour les blocs qui n'ont qu'un média). */
const mediaFields = (label = 'Image ou vidéo') => ({ src: mediaField(label), alt: alt(), playback: playback() });

/** Grille (12 colonnes) : le fichier sur toute la largeur, puis description et lecture côte à côte. */
const MEDIA_LAYOUT = [12, 8, 4];
const mediaObject = (label?: string) => fields.object(mediaFields(label), { layout: MEDIA_LAYOUT });

const mediaLabel = (src: string) => src.split('/').pop() || 'Média';

const shorten = (text: string, length = 50) => (text.length > length ? `${text.slice(0, length)}…` : text);

/**
 * Corps d'une étude de cas : blocs au choix, affichés dans l'ordre de la liste
 * (rendu : src/components/CaseBlocks.astro). Les chapitres se numérotent seuls.
 */
const blocksFr = fields.blocks(
    {
        chapter: {
            label: 'Chapitre (titre + texte)',
            itemLabel: (props) => `Chapitre — ${props.fields.title.value || 'sans titre'}`,
            schema: fields.object({
                title: fields.text({ label: 'Titre', description: 'Ex. : Contexte. Le numéro (01, 02…) est ajouté automatiquement.' }),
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
        description: 'Ajoute, déplace ou supprime des blocs : la page les affiche dans cet ordre, entre l’introduction et l’identité.',
    },
);

/**
 * Blocs de la traduction anglaise : uniquement les textes. Chaque bloc traduit
 * celui de la fiche française au même rang, s'il est du même type.
 */
const altEn = () => fields.text({ label: 'Description (texte alternatif)' });
const blocksEn = fields.blocks(
    {
        chapter: {
            label: 'Chapitre',
            itemLabel: (props) => `Chapitre — ${props.fields.title.value || '(français)'}`,
            schema: fields.object({
                title: fields.text({ label: 'Titre' }),
                text: fields.array(fields.text({ label: 'Paragraphe', multiline: true }), {
                    label: 'Paragraphes',
                    description: SAME_ORDER,
                    itemLabel: (props) => shorten(props.value) || 'Paragraphe',
                }),
            }),
        },
        lead: {
            label: 'Grand paragraphe',
            itemLabel: (props) => `Grand paragraphe — ${shorten(props.fields.text.value) || '(français)'}`,
            schema: fields.object({ text: fields.text({ label: 'Texte', multiline: true }) }),
        },
        quote: {
            label: 'Phrase-clé',
            itemLabel: (props) => `Phrase-clé — ${shorten(props.fields.text.value) || '(français)'}`,
            schema: fields.object({ text: fields.text({ label: 'Phrase' }) }),
        },
        browser: {
            label: 'Capture desktop',
            itemLabel: () => 'Capture desktop',
            schema: fields.object({ alt: altEn() }),
        },
        mobiles: {
            label: 'Écrans mobiles',
            itemLabel: () => 'Écrans mobiles',
            schema: fields.object({
                screens: fields.array(fields.object({ alt: altEn() }), { label: 'Écrans', description: SAME_ORDER, itemLabel: (props) => shorten(props.fields.alt.value) || 'Écran' }),
                photo: fields.object({ alt: altEn() }, { label: 'Photo' }),
            }),
        },
        split: {
            label: 'Capture large + photo',
            itemLabel: () => 'Capture + photo',
            schema: fields.object({
                screen: fields.object({ alt: altEn() }, { label: 'Capture' }),
                photo: fields.object({ alt: altEn() }, { label: 'Photo' }),
            }),
        },
        image: {
            label: 'Image ou vidéo pleine largeur',
            itemLabel: () => 'Pleine largeur',
            schema: fields.object({ alt: altEn(), caption: fields.text({ label: 'Légende' }) }),
        },
        embed: {
            label: 'Vidéo YouTube / Vimeo',
            itemLabel: (props) => `Vidéo en ligne — ${props.fields.title.value || '(français)'}`,
            schema: fields.object({ title: fields.text({ label: 'Titre de la vidéo' }), caption: fields.text({ label: 'Légende' }) }),
        },
        gallery: {
            label: 'Galerie',
            itemLabel: () => 'Galerie',
            schema: fields.object({
                images: fields.array(fields.object({ alt: altEn() }), { label: 'Images ou vidéos', description: SAME_ORDER, itemLabel: (props) => shorten(props.fields.alt.value) || 'Média' }),
            }),
        },
    },
    {
        label: 'Contenu de la page',
        description: 'Mêmes blocs, dans le même ordre que la fiche française : chaque bloc traduit celui du même rang. Un bloc d’un autre type, ou un champ vide, garde le français.',
    },
);

export default config({
    storage: { kind: 'local' },
    locale: 'fr-FR',

    ui: {
        brand: { name: 'Portfolio — Matthias Benoit' },
        navigation: {
            Projets: ['projects', 'projectsEn'],
            Pages: ['home', 'about', 'contact'],
        },
    },

    collections: {
        projects: collection({
            label: 'Projets (français)',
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
                category: fields.text({ label: 'Catégorie', description: 'Ex. : Culture — Théâtre national' }),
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
                image: image('Image principale'),
                imageAlt: fields.text({ label: 'Description de l’image principale (texte alternatif)' }),
                intro: fields.text({ label: 'Introduction', multiline: true }),
                blocks: blocksFr,
                theme: fields.object(
                    {
                        background: colorField('Couleur d’accent (fond)'),
                        foreground: colorField('Texte sur l’accent'),
                    },
                    { label: 'Couleurs de la page', layout: [6, 6] },
                ),
                identity: fields.object(
                    {
                        colors: fields.array(
                            fields.object(
                                {
                                    name: fields.text({ label: 'Nom' }),
                                    hex: colorField('Couleur'),
                                    on: colorField('Texte dessus'),
                                },
                                { layout: [4, 4, 4] },
                            ),
                            { label: 'Couleurs', itemLabel: (props) => `${props.fields.name.value} ${props.fields.hex.value}` },
                        ),
                        fonts: fields.array(
                            fields.object(
                                {
                                    role: fields.text({ label: 'Usage', description: 'Ex. : Titres' }),
                                    name: fields.text({ label: 'Typographie' }),
                                },
                                { layout: [5, 7] },
                            ),
                            { label: 'Typographies', itemLabel: (props) => props.fields.name.value || 'Typographie' },
                        ),
                    },
                    { label: 'Identité' },
                ),
            },
        }),

        projectsEn: collection({
            label: 'Projets (anglais)',
            path: 'src/data/projects/en/*',
            format: { data: 'json' },
            slugField: 'project',
            columns: ['title'],
            previewUrl: '/en/{slug}',
            schema: {
                project: fields.slug({
                    name: { label: 'Projet traduit' },
                    slug: {
                        label: 'Identifiant du projet français',
                        description: 'Doit être identique à celui de la fiche française (ex. : theatre-chaillot), sinon la traduction est ignorée.',
                    },
                }),
                title: fields.text({ label: 'Titre', description: 'Vide = titre français' }),
                tagline: fields.text({ label: 'Accroche' }),
                category: fields.text({ label: 'Catégorie' }),
                client: fields.text({ label: 'Client' }),
                role: fields.text({ label: 'Rôle' }),
                services: fields.array(fields.text({ label: 'Service' }), {
                    label: 'Services',
                    description: SAME_ORDER,
                    itemLabel: (props) => props.value,
                }),
                imageAlt: fields.text({ label: 'Description de l’image principale (texte alternatif)' }),
                intro: fields.text({ label: 'Introduction', multiline: true }),
                blocks: blocksEn,
                identity: fields.object(
                    {
                        colors: fields.array(fields.object({ name: fields.text({ label: 'Nom' }) }), {
                            label: 'Noms des couleurs',
                            description: SAME_ORDER,
                            itemLabel: (props) => props.fields.name.value || 'Couleur',
                        }),
                        fonts: fields.array(fields.object({ role: fields.text({ label: 'Usage' }) }), {
                            label: 'Usages des typographies',
                            description: SAME_ORDER,
                            itemLabel: (props) => props.fields.role.value || 'Typographie',
                        }),
                    },
                    { label: 'Identité' },
                ),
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
            },
        }),

        about: singleton({
            label: 'À propos',
            path: 'src/data/about-data',
            previewUrl: '/about',
            format: { data: 'json' },
            schema: {
                // Commune aux deux langues (texte alternatif : src/i18n/ui.js)
                photo: mediaField('Photo (portrait à côté du titre)', { video: false, optional: true }),
                ...Object.fromEntries(
                    ['fr', 'en'].map((lang) => [
                        lang,
                        fields.object(
                            {
                                hero: fields.object({
                                    title: fields.text({ label: 'Titre', description: 'Retour à la ligne : </br>' }),
                                    description: fields.text({ label: 'Présentation (sous le titre)', multiline: true }),
                                }),
                                skills: fields.array(fields.text({ label: 'Compétence' }), {
                                    label: 'Compétences (bas de page)',
                                    itemLabel: (props) => props.value,
                                }),
                            },
                            { label: lang === 'fr' ? 'Français' : 'Anglais' },
                        ),
                    ]),
                ),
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
                ...Object.fromEntries(
                    ['fr', 'en'].map((lang) => [
                        lang,
                        fields.object(
                            {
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
                            },
                            { label: lang === 'fr' ? 'Français' : 'Anglais' },
                        ),
                    ]),
                ),
            },
        }),
    },
});
