// Connexion par email + mot de passe. AUCUNE inscription publique.
import { attendre } from "../outils/attente.js";
import { sb } from "../outils/supabase.js";
import { $, bloquer, toast, traduireErreur } from "../outils/ui.js";

export function init({ onMotDePasseChange }) {
  $("#form-connexion").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const d = Object.fromEntries(new FormData(f));
    bloquer(f, true);
    const { error } = await attendre("connexion", () => sb.auth.signInWithPassword({ email: d.email.trim(), password: d.password })) || {};
    bloquer(f, false);
    if (error) return toast(traduireErreur(error), "erreur");
    f.reset(); // la suite est gérée par onAuthStateChange (main.js)
  });

  $("#btn-oubli").addEventListener("click", async () => {
    const email = $("#form-connexion").email.value.trim();
    if (!email) return toast("Saisissez d'abord votre email.", "erreur");
    const { error } = await attendre("oubli", () => sb.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin + location.pathname,
    })) || { error: "ignore" };
    if (error === "ignore") return;
    if (error) return toast(traduireErreur(error), "erreur");
    toast("Si ce compte existe, un email de réinitialisation a été envoyé.", "succes");
  });

  $("#form-nouveau-mdp").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    bloquer(f, true);
    const { error } = await attendre("mdp", () => sb.auth.updateUser({ password: f.password.value })) || { error: "ignore" };
    bloquer(f, false);
    if (error === "ignore") return;
    if (error) return toast(traduireErreur(error), "erreur");
    f.reset();
    toast("Mot de passe modifié.", "succes");
    const { data } = await sb.auth.getSession();
    onMotDePasseChange(data.session ? data.session.user : null);
  });
}
