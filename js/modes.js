/* Echoes of the Tide — game modes.

   To add a mode, add an entry here. The lobby lists every entry automatically.
     canBump  – action button shoves nearby rivals
     respawn  – out-of-air divers respawn (true) or wait for a teammate's rescue (false)
     setup(g), onBank(g, p, n), check(g) -> result|undefined, timeUp(g) -> result,
     status(g) -> { label, value, pct }
   A result is { title, sub, win?, winner? }. */
'use strict';

const MODES = {
  coop: {
    name: 'Co-op',
    blurb: 'Everyone chips in to one pearl quota. If you run out of air you just float there, sulking, until a friend bumps or harpoons you back.',
    canBump: false, respawn: false,
    setup(g) { g.quota = CFG.coopQuota(g.players.length); },
    onBank(g, p, n) { g.teamBank += n; },
    check(g) {
      if (g.teamBank >= g.quota)
        return { win: true, title: 'Haul secured!', sub: `${g.teamBank} pearls in the bank and ${fmtTime(g.timeLeft)} left on the clock. Not bad.` };
      if (g.players.every(p => p.stranded))
        return { win: false, title: 'Glub.', sub: `Everybody ran out of air. You had ${g.teamBank} of ${g.quota} pearls.` };
    },
    timeUp(g) { return { win: false, title: 'The tide wins this one', sub: `Time’s up at ${g.teamBank} of ${g.quota}. So close. Or not. Either way, again?` }; },
    status(g) { return { label: 'Team quota', value: `${g.teamBank} / ${g.quota}`, pct: g.teamBank / g.quota }; },
  },

  versus: {
    name: 'Versus',
    blurb: `Every diver for themselves. First to bank enough pearls wins (5 on Normal). Bump people to shake pearls loose and slam gates in their faces.`,
    canBump: true, respawn: true,
    setup(g) { g.target = CFG.versusTarget; },
    onBank() {},
    check(g) {
      const w = g.players.find(p => p.banked >= g.target);
      if (w) return { winner: w, title: `${w.name} wins!`, sub: `${g.target} pearls banked first. Gloat responsibly.` };
    },
    timeUp(g) {
      const s = [...g.players].sort((a, b) => b.banked - a.banked);
      if (s.length > 1 && s[0].banked === s[1].banked) return { title: 'Tie!', sub: `Time ran out with the lead tied at ${s[0].banked}.` };
      return { winner: s[0], title: `${s[0].name} wins!`, sub: `Most pearls banked when time ran out (${s[0].banked}).` };
    },
    status(g) {
      const best = Math.max(...g.players.map(p => p.banked));
      return { label: `First to ${g.target}`, value: `Lead ${best}`, pct: best / g.target };
    },
  },

  // Two sides, banking into one team pot. 1v1 is just teams of one.
  teams: {
    name: 'Teams', hidden: true,
    blurb: 'Two sides, one pot each. Stomp the other team, steal their pearls, and cover your teammates.',
    canBump: true, respawn: true, teams: true,
    setup(g) { g.target = Math.round(CFG.versusTarget * (1 + 0.5 * (g.teamSize - 1))); },
    onBank() {},
    check(g) {
      const t = g.teamScore.findIndex(v => v >= g.target);
      if (t >= 0) return teamResult(g, t, `Banked ${g.target} first.`);
    },
    timeUp(g) {
      const [a, b] = g.teamScore;
      if (a === b) return { title: 'Tie!', sub: `${a} each when the clock ran out.` };
      return teamResult(g, a > b ? 0 : 1, `Ahead ${Math.max(a, b)} to ${Math.min(a, b)} at the whistle.`);
    },
    status(g) {
      const [a, b] = g.teamScore;
      return { label: `First to ${g.target}`, value: g.teamSize === 1 ? `${a} – ${b}` : `Coral ${a} · Kelp ${b}`, pct: Math.max(a, b) / g.target };
    },
  },
};
function teamResult(g, t, sub) {
  const side = g.players.filter(p => p.team === t);
  const title = g.teamSize === 1 ? `${side[0].name} wins!` : `${TEAM_NAMES[t]} wins!`;
  return { winTeam: t, winner: g.teamSize === 1 ? side[0] : null, title, sub };
}

/* What the menus offer. Each maps to a mode plus a team size. */
const FORMATS = {
  coop: { t: 'Co-op', mode: 'coop' },
  versus: { t: 'Free-for-all', mode: 'versus' },
  '1v1': { t: '1 v 1', mode: 'teams', size: 1 },
  '2v2': { t: '2 v 2', mode: 'teams', size: 2 },
  '3v3': { t: '3 v 3', mode: 'teams', size: 3 },
};
const formatOf = f => FORMATS[f] || FORMATS.coop;