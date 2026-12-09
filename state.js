// État partagé minimal de la session en cours.
export const state = { user: null, me: null, partner: null, device: null };

export function reinitialiser() {
  state.user = null; state.me = null; state.partner = null; state.device = null;
}
