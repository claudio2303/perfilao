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

As cartas ficam em [`data/cards.ts`](./data/cards.ts). Cada carta usada na partida tem 20 dicas; as dicas especiais iniciadas por `EFEITO:` são interpretadas como regras do jogo. São aceitos `Avance N casas`, `Volte N casas`, `Escolha alguém para avançar N casas`, `Escolha alguém para voltar N casas` e `Perca sua próxima vez`. Avançar, voltar e perder a vez afetam o leitor; as dicas que dizem “Escolha alguém” pedem um alvo. O efeito só é aplicado se o leitor selecionar essa dica.

Ao adicionar cartas, mantenha 20 dicas e use uma dessas formulações para efeitos. Cartas com uma dica de efeito em outra formulação são rejeitadas para evitar que o texto e a regra do jogo divirjam.

## Desenvolvimento

```bash
npm install
npm run dev
```
