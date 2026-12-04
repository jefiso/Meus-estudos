// Entrega ao navegador o endereço do Supabase e a chave PÚBLICA (publishable/anon).
// Essa chave pode ser pública: quem protege os dados são as regras (RLS) do banco.
export default function handler(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ erro: "SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY não estão configuradas na Vercel." });
  }
  res.setHeader("Cache-Control", "public, max-age=300");
  return res.status(200).json({ supabaseUrl, supabaseKey });
}
