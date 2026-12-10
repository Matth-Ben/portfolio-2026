/**
 * Champ média de Keystatic : chemin d'une image (ou d'une vidéo) de
 * public/images, avec en dessous :
 *  - « Téléverser un fichier » : envoie un fichier de l'ordinateur dans le
 *    dossier du projet et remplit le chemin ;
 *  - une liste des fichiers déjà présents dans ce dossier ;
 *  - un aperçu du média choisi.
 *
 * Le stockage reste un simple chemin texte ("/images/danka/hero.jpg") : rien
 * n'est renommé ni déplacé à l'enregistrement, contrairement au champ image
 * de Keystatic. Le téléversement passe par keystatic/media-server.mjs, actif
 * seulement avec `npm run dev`.
 *
 * Écrit sans JSX : le fichier est aussi chargé hors de Vite (lecture des
 * contenus en Node).
 */
import { createElement as h, useCallback, useEffect, useRef, useState } from 'react';
import { fields } from '@keystatic/core';
import { ActionButton } from '@keystar/ui/button';
import { Flex } from '@keystar/ui/layout';
import { Item, Picker } from '@keystar/ui/picker';
import { Text } from '@keystar/ui/typography';

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'svg'];
const VIDEO_EXTENSIONS = ['mp4', 'webm'];

export const isVideoPath = (value = '') => VIDEO_EXTENSIONS.includes(value.split('.').pop()?.toLowerCase() || '');

/**
 * Dossier de public/images où ranger les fichiers : celui du média déjà
 * choisi, sinon celui du projet en cours d'édition, sinon "uploads".
 */
function folderFor(value: string) {
    const fromValue = /^\/images\/([^/]+)\//.exec(value || '')?.[1];
    if (fromValue) return fromValue;
    if (typeof window === 'undefined') return 'uploads';
    const fromPage = /\/keystatic\/collection\/projects\/item\/([^/]+)/.exec(window.location.pathname)?.[1];
    return fromPage || 'uploads';
}

type InputProps = {
    value: string;
    onChange(value: string): void;
    autoFocus?: boolean;
    forceValidation?: boolean;
};

function MediaInput(props: InputProps & { base: any; video: boolean }) {
    const { base, video, ...inputProps } = props;
    const { value, onChange } = inputProps;
    const extensions = video ? [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS] : IMAGE_EXTENSIONS;
    const folder = folderFor(value);
    const fileInput = useRef<HTMLInputElement>(null);
    const [files, setFiles] = useState<string[]>([]);
    const [status, setStatus] = useState<{ busy?: boolean; error?: string }>({});

    const refresh = useCallback(() => {
        fetch(`/__media/list?folder=${encodeURIComponent(folder)}`)
            .then((response) => (response.ok ? response.json() : { files: [] }))
            .then((data) => setFiles((data.files || []).filter((file: string) => extensions.includes(file.split('.').pop()!.toLowerCase()))))
            .catch(() => setFiles([]));
    }, [folder, video]);

    useEffect(refresh, [refresh]);

    const upload = async (file: File) => {
        setStatus({ busy: true });
        try {
            const response = await fetch(
                `/__media/upload?folder=${encodeURIComponent(folder)}&name=${encodeURIComponent(file.name)}`,
                { method: 'POST', body: file, headers: { 'x-media-upload': '1' } },
            );
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.path) throw new Error(data.error || 'Téléversement impossible.');
            onChange(data.path);
            refresh();
            setStatus({});
        } catch (error) {
            setStatus({ error: error instanceof Error ? error.message : String(error) });
        }
    };

    const preview = value && files.includes(value);

    return h(
        Flex,
        { direction: 'column', gap: 'regular' },
        h(base.Input, inputProps),
        h(
            Flex,
            { gap: 'regular', alignItems: 'center', wrap: true },
            h(
                ActionButton,
                { onPress: () => fileInput.current?.click(), isDisabled: status.busy },
                status.busy ? 'Envoi en cours…' : 'Téléverser un fichier',
            ),
            files.length > 0 &&
                h(
                    Picker,
                    {
                        'aria-label': `Fichiers de /images/${folder}/`,
                        placeholder: `Ou choisir dans /images/${folder}/`,
                        items: files.map((file) => ({ id: file, name: file.split('/').pop() })),
                        selectedKey: files.includes(value) ? value : null,
                        onSelectionChange: (key: any) => key && onChange(String(key)),
                    },
                    (item: { id: string; name: string }) => h(Item, { key: item.id }, item.name),
                ),
            h('input', {
                ref: fileInput,
                type: 'file',
                hidden: true,
                accept: extensions.map((ext) => `.${ext}`).join(','),
                onChange: (event: any) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) upload(file);
                },
            }),
        ),
        status.error && h(Text, { color: 'critical' }, status.error),
        preview &&
            (isVideoPath(value)
                ? h('video', { src: value, muted: true, playsInline: true, preload: 'metadata', style: previewStyle })
                : h('img', { src: value, alt: '', style: previewStyle })),
    );
}

const previewStyle = { display: 'block', maxWidth: '280px', maxHeight: '180px', borderRadius: '6px', objectFit: 'cover' as const };

const pattern = (extensions: string[], optional: boolean) => ({
    regex: new RegExp(`${optional ? '^$|' : ''}^/images/.+\\.(${extensions.join('|')})$`, 'i'),
    message: `Chemin attendu : /images/dossier/fichier (${extensions.join(', ')})`,
});

/**
 * @param label        libellé du champ
 * @param video        accepte aussi les vidéos (mp4, webm)
 * @param optional     peut rester vide (rien n'est alors affiché)
 */
export function mediaField(label: string, { video = true, optional = false, description = '' } = {}) {
    const extensions = video ? [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS] : IMAGE_EXTENSIONS;
    const base = fields.text({
        label,
        description:
            description ||
            (video
                ? `${optional ? 'Facultatif. ' : ''}Image ou vidéo (mp4, webm) : téléverse un fichier ou indique son chemin, ex. /images/danka/hero.jpg`
                : `${optional ? 'Facultatif. ' : ''}Image : téléverse un fichier ou indique son chemin, ex. /images/danka/hero.jpg`),
        validation: { isRequired: !optional, pattern: pattern(extensions, optional) },
    });
    return { ...base, Input: (props: InputProps) => h(MediaInput, { ...props, base, video }) };
}
