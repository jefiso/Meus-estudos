// Arquivos que começam com "_" não viram rotas na Vercel: isto é só um ajudante.
import { createClient } from "@supabase/supabase-js";

// Cria um cliente do Supabase "em nome" do usuário que fez o pedido.
// Assim o banco aplica as mesmas regras (RLS) que valem para o navegador.
export function clienteDoUsuario(token) {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function emailPermitido(email) {
  const lista = (process.env.EMAILS_PERMITIDOS || "")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return lista.length > 0 && lista.includes(String(email || "").toLowerCase());
}
