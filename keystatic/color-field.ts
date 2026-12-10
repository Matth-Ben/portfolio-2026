/**
 * Champ couleur de Keystatic : une pastille cliquable (sélecteur de couleur du
 * système) à côté du code hexadécimal, toujours modifiable à la main.
 * Stockage inchangé : "#6e46ff".
 *
 * Écrit sans JSX, comme media-field.ts.
 */
import { createElement as h } from 'react';
import { fields } from '@keystatic/core';
import { Flex } from '@keystar/ui/layout';

const HEX = /^#[0-9a-f]{6}$/i;

type InputProps = {
    value: string;
    onChange(value: string): void;
    autoFocus?: boolean;
    forceValidation?: boolean;
};

function ColorInput(props: InputProps & { base: any }) {
    const { base, ...inputProps } = props;
    const { value, onChange } = inputProps;
    const valid = HEX.test(value || '');

    return h(
        Flex,
        { gap: 'regular', alignItems: 'end' },
        h(
            'label',
            {
                title: 'Choisir une couleur',
                style: {
                    position: 'relative',
                    flex: '0 0 auto',
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    border: '1px solid rgba(0, 0, 0, 0.2)',
                    cursor: 'pointer',
                    // Damier sous une couleur invalide ou vide
                    background: valid ? value : 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 10px 10px',
                },
            },
            h('input', {
                type: 'color',
                value: valid ? value.toLowerCase() : '#000000',
                onChange: (event: any) => onChange(event.target.value),
                'aria-label': 'Choisir une couleur',
                style: { position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' },
            }),
        ),
        h('div', { style: { flex: '1 1 auto', minWidth: 0 } }, h(base.Input, inputProps)),
    );
}

export function colorField(label: string, { description = '' } = {}) {
    const base = fields.text({
        label,
        description,
        validation: { isRequired: true, pattern: { regex: HEX, message: 'Format attendu : #6e46ff' } },
    });
    return { ...base, Input: (props: InputProps) => h(ColorInput, { ...props, base }) };
}
