// Player profiles, kept in this browser only.
import { DEFAULT_BAG, fillYardages } from './clubs.js';

const KEY = 'phone-golf.v1';
export const PLAYER_COLORS = ['#ffd23f', '#ee4b2b', '#7fd0ee', '#f0a6d2'];

export function newPlayer(name = '') {
  return { id: `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, name, hand: 'right', bag: [...DEFAULT_BAG], entered: {}, swing: null };
}

const initial = () => {
  const p = newPlayer('Player 1');
  return { players: [p], playing: [p.id], holes: 5, wind: 'breezy', game: 'pin', mode: 'thumb', forgiveness: 'normal', records: {}, saved: null };
};

export function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.players?.length) return { ...initial(), ...saved };
  } catch { /* unreadable or blocked storage: start fresh */ }
  return initial();
}

export function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private browsing: play without saving */ }
}

/** The player as the game needs it, with blank yardages filled in. */
export const forGame = (p) => ({ ...p, yardages: fillYardages(p.entered) });
