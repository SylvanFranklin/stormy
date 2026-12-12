import { mount, type Component } from 'svelte';
import { installPressButtons } from './press-buttons.js';
import { installMazeCues } from './maze-cue.ts';
import './theme.css';
import './button-selection.css';
import './colors.css';
import './phase-colors.css';
import Lobby from './Lobby.svelte';
installPressButtons();
installMazeCues();
const path = location.pathname.replace(/\/$/, '');
async function start() {
const component = (path === '/trial-combat' ? (await import('./TrialCombat.svelte')).default : path === '/state' ? (await import('./StateViewer.svelte')).default : path === '/color-palette' ? (await import('./ColorPalette.svelte')).default : Lobby) as Component<Record<string, unknown>>;
const props = path === '/trial-combat' ? {standalone:true} : {};
mount(component, { target: document.getElementById('app'), props });
}
void start();
