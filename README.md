# Perfilão

## Persistência e tempo real na Vercel

As salas são armazenadas no Supabase e os navegadores recebem avisos de atualização pelo Supabase Realtime. Isso evita consultar a API continuamente durante partidas ativas. Para configurar:

1. Crie um projeto Supabase.
2. Execute [`supabase/schema.sql`](./supabase/schema.sql) no SQL Editor do projeto.
3. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` na Vercel.
4. Faça um novo deploy depois de salvar as variáveis.

`SUPABASE_SERVICE_ROLE_KEY` é um segredo de servidor: nunca use o prefixo `NEXT_PUBLIC_` nele nem o exponha ao navegador. A chave anon é pública e usada somente para conectar os clientes ao Realtime. As salas expiram após sete dias sem atualizações.

Em desenvolvimento, copie `.env.example` para `.env.local` e preencha as credenciais. Sem configuração, o servidor local usa memória (as salas desaparecem ao reiniciar) e o navegador usa uma consulta de contingência a cada 15 segundos enquanto não há conexão Realtime. Em produção, a API retorna erro explícito quando Supabase não está configurado.

## Desenvolvimento

```bash
npm install
npm run dev
```
