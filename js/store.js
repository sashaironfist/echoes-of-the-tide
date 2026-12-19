/* Echoes of the Tide — saved settings and stars.
   The normal site keeps them in this browser's localStorage. The Arena build
   (arena/) swaps these two functions for IUArena.storage, see js/arena.js. */
'use strict';

const STORE = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } },
};
