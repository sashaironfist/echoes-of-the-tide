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
    blurb: 'Bank a shared quota of Echo Pearls before the clock runs out. Divers who run dry float helplessly until a teammate touches them or harpoons them back.',
    canBump: false, respawn: false,
    setup(g) { g.quota = CFG.coopQuota(g.players.length); },
    onBank(g, p, n) { g.teamBank += n; },
    check(g) {
      if (g.teamBank >= g.quota)
        return { win: true, title: 'Quota reached!', sub: `The crew banked ${g.teamBank} Echo Pearls with ${fmtTime(g.timeLeft)} to spare.` };
      if (g.players.every(p => p.stranded))
        return { win: false, title: 'Out of air', sub: `Every diver ran dry with ${g.teamBank} of ${g.quota} pearls banked.` };
    },
    timeUp(g) { return { win: false, title: 'The tide wins', sub: `${g.teamBank} of ${g.quota} pearls banked before time ran out.` }; },
    status(g) { return { label: 'Team quota', value: `${g.teamBank} / ${g.quota}`, pct: g.teamBank / g.quota }; },
  },

  versus: {
    name: 'Versus',
    blurb: `First diver to bank the target number of Echo Pearls (5 on Normal) wins. Bump rivals to knock pearls loose, and flip levers to shut gates in their way.`,
    canBump: true, respawn: true,
    setup(g) { g.target = CFG.versusTarget; },
    onBank() {},
    check(g) {
      const w = g.players.find(p => p.banked >= g.target);
      if (w) return { winner: w, title: `${w.name} wins!`, sub: `First to bank ${g.target} Echo Pearls.` };
    },
    timeUp(g) {
      const s = [...g.players].sort((a, b) => b.banked - a.banked);
      if (s.length > 1 && s[0].banked === s[1].banked) return { title: 'Dead heat', sub: `Time ran out with the lead tied at ${s[0].banked}.` };
      return { winner: s[0], title: `${s[0].name} wins!`, sub: `Most pearls banked when time ran out (${s[0].banked}).` };
    },
    status(g) {
      const best = Math.max(...g.players.map(p => p.banked));
      return { label: `First to ${g.target}`, value: `Lead ${best}`, pct: best / g.target };
    },
  },
};
