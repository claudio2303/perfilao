# Perfilão

## Persistência e tempo real na Vercel

As salas são armazenadas no Supabase e os navegadores recebem avisos de atualização pelo Supabase Realtime. Isso evita consultar a API continuamente durante partidas ativas. Para configurar:

1. Crie um projeto Supabase.
2. Execute [`supabase/schema.sql`](./supabase/schema.sql) no SQL Editor do projeto.
3. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` na Vercel.
4. Faça um novo deploy depois de salvar as variáveis.

`SUPABASE_SERVICE_ROLE_KEY` é um segredo de servidor: nunca use o prefixo `NEXT_PUBLIC_` nele nem o exponha ao navegador. A chave anon é pública e usada somente para conectar os clientes ao Realtime. As salas expiram após sete dias sem atualizações.

Em desenvolvimento, copie `.env.example` para `.env.local` e preencha as credenciais. Sem configuração, o servidor local usa memória (as salas desaparecem ao reiniciar) e o navegador usa uma consulta de contingência a cada 15 segundos enquanto não há conexão Realtime. Em produção, a API retorna erro explícito quando Supabase não está configurado.

## Cartas e efeitos

As cartas ficam em [`data/cards.ts`](./data/cards.ts). Cada carta usada na partida tem 20 dicas; as dicas especiais iniciadas por `EFEITO:` são interpretadas como regras do jogo. São aceitos `Avance N casas`, `Volte N casas`, `Escolha alguém para avançar N casas`, `Escolha alguém para voltar N casas` e `Perca sua próxima vez`. Se o leitor selecionar a dica especial, ele escolhe qual participante recebe o efeito, inclusive a si próprio.

Todos os peões começam na casa 0, antes da primeira casa do percurso; recuos de efeito não levam ninguém abaixo de 0.

Ao adicionar cartas, mantenha 20 dicas e use uma dessas formulações para efeitos. Cartas com uma dica de efeito em outra formulação são rejeitadas para evitar que o texto e a regra do jogo divirjam.

## Painel de TV

No navegador da TV, abra o link compartilhado pelo anfitrião para o painel (`?room=CÓDIGO&view=tv`). O painel foi ajustado para telas widescreen 16:9 e validado em emulação de navegador nas resoluções 1280×720, 1366×768 e 1920×1080. Na LG webOS, use o zoom padrão (100%) e o modo de tela cheia do navegador, se disponível. A emulação não substitui um teste físico no modelo e na versão de webOS específicos.

## Desenvolvimento

```bash
npm install
npm run dev
```
