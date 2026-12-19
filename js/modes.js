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
};
