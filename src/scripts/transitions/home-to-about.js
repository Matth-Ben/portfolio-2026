import { createHomeToSidebar } from './sidebar.js';

/**
 * Transition: Home → About
 * Séquence : interface out → la section rétrécit en bande latérale → contenu in
 */
export default createHomeToSidebar('about');
