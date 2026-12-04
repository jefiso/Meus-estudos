# 📚 Meus Estudos · CFO 2026

Site responsivo (celular e computador) para acompanhar o estudo do edital do CFO 2026.

- As **13 matérias** e os **260 tópicos** vêm da planilha `EDIT_CFO_2026.xlsx` (abas *EDITAL* e *CONTEÚDO GERAL*, com o número de questões de cada matéria).
- Cada tópico pode estar **Não estudado**, **Estudado** (você marcou, mas ainda falta o resumo) ou **Concluído**.
- Para **concluir** um tópico você escreve um resumo, e o **Claude** dá uma nota de 0 a 10 com pontos fortes e o que faltou. Com nota **7 ou mais**, o tópico fica concluído.
- O progresso fica salvo no navegador. Em *Ajustes* dá para exportar e importar um backup.

## Como funciona por dentro

```
public/            site (HTML, CSS e JavaScript puro, sem build)
  index.html
  style.css
  app.js           telas, progresso (localStorage) e painel de resumo
  materias.js      lista de matérias e tópicos do edital
api/avaliar.js     função de servidor que chama o Claude
vercel.json        configuração da hospedagem
```

A chave da API do Claude **nunca** vai para o navegador. O site chama `/api/avaliar`, que roda no servidor da Vercel e usa a chave guardada numa variável de ambiente. Uma senha (`APP_SENHA`) impede que outras pessoas usem a sua cota.

## Como colocar no ar (Vercel, gratuito)

1. Crie uma chave da API em <https://console.anthropic.com/settings/keys> (é uma conta separada do claude.ai, e cobra por uso: cada avaliação custa centavos).
2. Entre em <https://vercel.com> com a sua conta do GitHub e clique em **Add New → Project**. Escolha o repositório `meus-estudos`.
3. Em **Environment Variables**, adicione:
   - `ANTHROPIC_API_KEY` = a chave do passo 1
   - `APP_SENHA` = uma senha que você inventar
4. Clique em **Deploy**. A Vercel te dá um endereço, por exemplo `meus-estudos.vercel.app`.
5. Abra o site, vá em **Ajustes** e digite a mesma senha do `APP_SENHA`. Faça isso em cada aparelho.

Toda vez que um commit novo chegar no GitHub, a Vercel publica a nova versão sozinha.

## Rodar no computador

```bash
npm install
npx vercel dev      # precisa das variáveis num arquivo .env.local
```

Só para ver as telas, sem a IA: `npx serve public`.

## Editar as matérias

Os tópicos ficam em `public/materias.js`. Cada tópico tem um `id` fixo: não mude os ids dos tópicos que você já estudou, senão o progresso deles se perde.
