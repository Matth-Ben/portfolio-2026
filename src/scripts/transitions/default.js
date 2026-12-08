import gsap from 'gsap';
import { getHomeSlider } from '../home-slider.js';
import { stopProjectScroll } from '../project.js';
import { preparePage, introPage } from './utils.js';

/**
 * Transition par défaut : simple fondu.
 * Utilisée pour tout couple de pages qui n'a pas de transition dédiée, pour
 * qu'une nouvelle page fonctionne correctement avant même d'avoir la sienne.
 */
export default {
    name: 'default-fade',

    async leave({ current }) {
        if (current.namespace === 'home') await getHomeSlider()?.prepareLeave({ expand: true });
        await gsap.to(current.container, { opacity: 0, duration: 0.4, ease: 'power2.in' });
        if (current.namespace === 'project-detail') stopProjectScroll();
    },

    async beforeEnter({ next }) {
        gsap.set(next.container, { opacity: 0 });
        await preparePage(next.namespace, next.container);
    },

    async afterEnter({ next }) {
        gsap.to(next.container, { opacity: 1, duration: 0.4, ease: 'power2.out', clearProps: 'opacity' });
        await introPage(next.namespace, next.container);
    },
};
