# 📚 Meus Estudos · CFO 2026

Site responsivo (celular e computador) para acompanhar o estudo do edital do CFO 2026.

- As **13 matérias** e os **260 tópicos** vêm da planilha `EDIT_CFO_2026.xlsx` (abas *EDITAL* e *CONTEÚDO GERAL*, com o número de questões de cada matéria).
- Cada tópico pode estar **Não estudado**, **Estudado** (você marcou, mas ainda falta o resumo) ou **Concluído**.
- Para **concluir** um tópico você escreve um resumo, e o **Claude** dá uma nota de 0 a 10 com pontos fortes e o que faltou. Com nota **7 ou mais**, o tópico fica concluído.
- **Login** com e-mail e senha. O progresso fica salvo na nuvem (Supabase) e aparece no celular e no computador.
- **Limite de uso** da IA: por padrão, 20 avaliações por hora e 60 por dia.

## Como funciona por dentro

```
public/              site (HTML, CSS e JavaScript puro, sem build)
  index.html
  style.css
  app.js             telas, login, progresso e painel de resumo
  materias.js        lista de matérias e tópicos do edital
  vendor/            biblioteca do Supabase (servida pelo próprio site)
api/avaliar.js       função de servidor que confere o login e o limite e chama o Claude
api/config.js        entrega ao navegador o endereço e a chave pública do Supabase
supabase/schema.sql  tabelas e regras de acesso do banco
vercel.json          configuração da hospedagem
```

## Segurança

- A chave do Claude (`ANTHROPIC_API_KEY`) fica só no servidor da Vercel. Ela não aparece no código nem no navegador.
- Só quem estiver logado **e** tiver o e-mail na lista `EMAILS_PERMITIDOS` consegue usar a IA.
- O banco tem regras (RLS): cada pessoa só lê e altera o próprio progresso.
- Cada avaliação fica registrada no banco sem permissão de apagar, então o limite por hora e por dia não pode ser burlado pelo navegador.
- Recomendado: no Console da Anthropic, em *Settings → Limits*, coloque um limite mensal de gastos.

## Como colocar no ar

### 1. Supabase (login e banco, gratuito)
1. Crie uma conta em <https://supabase.com> e clique em **New project**. Guarde a senha do banco num lugar seguro (o site não usa).
2. No projeto, abra **SQL Editor → New query**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Project Settings → API Keys**, copie a **Project URL** e a chave **publishable** (ou a `anon`, nos projetos antigos). **Não** use a chave `secret`/`service_role`.

### 2. Vercel (hospedagem, gratuita)
1. Em <https://vercel.com/new>, importe o repositório `meus-estudos`.
2. Em **Settings → Environment Variables**, adicione:

| Variável | Valor |
|---|---|
| `ANTHROPIC_API_KEY` | sua chave da API do Claude (<https://console.anthropic.com/settings/keys>) |
| `SUPABASE_URL` | a Project URL do Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | a chave publishable (ou anon) do Supabase |
| `EMAILS_PERMITIDOS` | o seu e-mail (se forem vários, separe por vírgula) |
| `LIMITE_POR_HORA` | opcional, padrão 20 |
| `LIMITE_POR_DIA` | opcional, padrão 60 |

3. Faça o deploy (ou **Redeploy**, se já tinha publicado antes, para as variáveis novas valerem).

### 3. Ligar os dois
1. No Supabase, em **Authentication → URL Configuration**, coloque o endereço do site da Vercel em **Site URL** (ex.: `https://meus-estudos.vercel.app`). É para onde o link de confirmação do e-mail leva.
2. Abra o site, clique em **Criar conta**, confirme pelo e-mail e entre.
3. Depois de criar a sua conta, desligue novos cadastros: **Authentication → Sign In / Providers → Allow new users to sign up** (desmarcar). Assim ninguém mais consegue criar conta no seu site.

Se você usava a primeira versão, o progresso salvo no navegador é levado para a nuvem automaticamente no primeiro login.

Toda vez que um commit novo chegar no GitHub, a Vercel publica a nova versão sozinha. A variável `APP_SENHA` da primeira versão não é mais usada e pode ser apagada.

## Rodar no computador

```bash
npm install
npx vercel dev      # precisa das variáveis num arquivo .env.local
```

## Editar as matérias

Os tópicos ficam em `public/materias.js`. Cada tópico tem um `id` fixo: não mude os ids dos tópicos que você já estudou, senão o progresso deles se perde.

## Atualizar a biblioteca do Supabase

O arquivo em `public/vendor/` é copiado de `node_modules/@supabase/supabase-js/dist/umd/supabase.js`. Para atualizar, rode `npm update @supabase/supabase-js`, copie o arquivo de novo com o número da versão no nome e troque o nome em `public/index.html`.
