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
  questoes.js        questões de treino (com gabarito) das matérias do CFO
  vendor/            biblioteca do Supabase (servida pelo próprio site)
api/avaliar.js       função de servidor que confere o login e o limite e chama o Claude
api/config.js        entrega ao navegador o endereço e a chave pública do Supabase
supabase/schema.sql  tabelas e regras de acesso do banco
vercel.json          configuração da hospedagem
```

### O caminho de uma avaliação

1. Você escreve o resumo de um tópico e clica em enviar.
2. O navegador manda o resumo para `/api/avaliar`, junto com o token de login do Supabase (uma espécie de "crachá" temporário que prova quem você é). A chave do Claude **não** está no navegador.
3. A função `api/avaliar.js`, que roda no servidor da Vercel, confere:
   - se o token é válido (se você está logado);
   - se o seu e-mail está na lista `EMAILS_PERMITIDOS`;
   - se você ainda não passou do limite por hora e por dia (contando as avaliações salvas no banco).
4. Só depois disso o servidor chama o Claude usando a chave guardada na variável `ANTHROPIC_API_KEY`.
5. O Claude devolve nota, comentário, pontos fortes e melhorias. O servidor repassa isso ao navegador, e com nota 7 ou mais o tópico vira **Concluído**.

O progresso (o estado de cada tópico) é salvo direto do navegador no Supabase. As regras do banco (RLS, em `supabase/schema.sql`) garantem que cada conta só enxerga e altera os próprios dados.

## Segurança

### Explicar como o site funciona não o deixa inseguro

Este README descreve o funcionamento do site de propósito. A segurança **não** depende de esconder como ele funciona (o código já é visível no repositório). Ela depende de três coisas que ninguém consegue ver:

1. **As chaves secretas**, que ficam só nas variáveis de ambiente da Vercel.
2. **O login**, feito pelo Supabase, com a lista de e-mails permitidos.
3. **As regras do banco (RLS)**, que valem mesmo que alguém mexa no navegador.

### O que é segredo e o que pode ser público

| Item | Pode aparecer no código ou no navegador? | Onde fica |
|---|---|---|
| `ANTHROPIC_API_KEY` (chave do Claude) | **Não, nunca.** Quem tiver essa chave gasta os seus créditos. | Só nas variáveis de ambiente da Vercel (e no seu `.env.local`, se rodar no computador) |
| Chave `secret` / `service_role` do Supabase | **Não, nunca.** Ela ignora as regras do banco. | O site não usa. Não coloque em lugar nenhum |
| Senha do banco do Supabase | **Não.** | Só no seu gerenciador de senhas. O site não usa |
| `SUPABASE_URL` e chave `publishable`/`anon` | Sim, foram feitas para ser públicas. Quem protege os dados é o RLS | Variáveis da Vercel, entregues ao navegador por `api/config.js` |
| `EMAILS_PERMITIDOS`, limites | Não são secretos, mas ficam nas variáveis para você mudar sem mexer no código | Variáveis da Vercel |

### Proteções que já existem

- A chave do Claude fica só no servidor da Vercel. Ela não aparece no código, no GitHub nem no navegador.
- Só quem estiver logado **e** tiver o e-mail na lista `EMAILS_PERMITIDOS` consegue usar a IA.
- O banco tem regras (RLS): cada pessoa só lê e altera o próprio progresso.
- Cada avaliação fica registrada no banco sem permissão de apagar, então o limite por hora e por dia não pode ser burlado pelo navegador.
- O texto do resumo é tratado só como conteúdo a avaliar: instruções escritas dentro dele são ignoradas pela IA.
- O `.gitignore` bloqueia arquivos `.env`, `.env.local` e parecidos, para que uma chave não seja enviada ao GitHub por engano. O arquivo `.env.example` mostra os nomes das variáveis, **sem** valores.

### Cuidados que dependem de você

- **Nunca** cole a chave do Claude no código, no README, em issues, em prints ou em mensagens. Se precisar mostrar a configuração, use o `.env.example`, que não tem valores.
- No Console da Anthropic, em *Settings → Limits*, coloque um **limite mensal de gastos**. Assim, mesmo no pior caso, o prejuízo tem teto.
- Depois de criar a sua conta, desligue novos cadastros no Supabase (passo 3 de "Como colocar no ar").
- Antes de cada commit, confira com `git status` que nenhum arquivo `.env` aparece na lista.

### Se a chave vazar (ou se você desconfiar)

Apagar a chave do arquivo **não basta**, porque ela continua no histórico do Git e pode já ter sido copiada. Faça assim:

1. Em <https://console.anthropic.com/settings/keys>, **desative/apague** a chave vazada.
2. Crie uma chave nova.
3. Na Vercel, em **Settings → Environment Variables**, troque o valor de `ANTHROPIC_API_KEY` e faça **Redeploy**.
4. Confira em *Usage* no Console da Anthropic se houve gasto estranho.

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
cp .env.example .env.local   # depois abra o .env.local e preencha as chaves
npx vercel dev
```

O `.env.local` fica só no seu computador: o `.gitignore` impede que ele vá para o GitHub. Se preferir, `npx vercel env pull .env.local` baixa as variáveis que já estão na Vercel.

## Editar as matérias

Os tópicos ficam em `public/materias.js`. Cada tópico tem um `id` fixo: não mude os ids dos tópicos que você já estudou, senão o progresso deles se perde.

## Atualizar a biblioteca do Supabase

O arquivo em `public/vendor/` é copiado de `node_modules/@supabase/supabase-js/dist/umd/supabase.js`. Para atualizar, rode `npm update @supabase/supabase-js`, copie o arquivo de novo com o número da versão no nome e troque o nome em `public/index.html`.
