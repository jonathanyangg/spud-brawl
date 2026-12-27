// Shared by the lobby, room workers and browser. Keep Three.js out of the relay.
export const MAPS = Object.freeze({
  depot: 'Depot', yard: 'Old Town', dunes: 'Dunes', frost: 'Frostbite',
  stack: 'Stackyard', highrise: 'Highrise', island: 'Spud Island', rock: 'Alcatraz',
});
export const BR_ONLY = ['island', 'rock'];
export const mapFor = (game, map) =>
  Object.hasOwn(MAPS, map) && (game === 'br' || !BR_ONLY.includes(map)) ? map : 'depot';
