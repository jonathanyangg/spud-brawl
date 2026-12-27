// Shared by the lobby, room workers and browser. Keep Three.js out of the relay.
export const MAPS = Object.freeze({
  depot: 'Depot', yard: 'Old Town', dunes: 'Dunes', frost: 'Frostbite',
  stack: 'Stackyard', highrise: 'Highrise', drydock: 'Drydock', island: 'Spud Island', rock: 'Alcatraz',
});
export const BR_ONLY = ['island', 'rock'];
export const mapFor = (game, map) =>
  Object.hasOwn(MAPS, map) && (game === 'br' || !BR_ONLY.includes(map)) ? map : 'depot';

// A solo match's preferred population. Team modes fill the selected sides instead.
const preferred = Object.freeze({
  depot: 5, yard: 5, dunes: 7, frost: 7, stack: 3, highrise: 7, drydock: 5, island: 11, rock: 19,
});
export const botCap = (map, game) => map === 'rock' && game === 'br' ? 50 : 11;
export const recommendedBots = (map, game) => preferred[mapFor(game, map)];
export const maxTeams = (sq, map) => Math.max(2, Math.floor((botCap(map, 'br') + 1) / Math.max(2, sq)));
export const suggestedTeams = (sq, map) => Math.min(maxTeams(sq, map),
  Math.max(2, Math.round((recommendedBots(map, 'br') + 1) / Math.max(2, sq))));
export function botOptions(map, game, online = false) {
  const values = online ? [0, 3, 5, 7] : [3, 5, 7];
  if (game === 'br') values.push(11);
  if (botCap(map, game) === 50) values.push(15, 19, 25, 30, 40, 50);
  return values;
}
