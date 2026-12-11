# Execução e publicação

## Windows

Instale Node.js 24 LTS. Na raiz, execute:

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev -- --hostname 127.0.0.1
```

Preencha `.env.local` com a URL e a chave publicável do Supabase **de homologação**. Use `http://127.0.0.1:3000` como origem local. Gere um segredo aleatório de recuperação com `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` em um terminal privado. A edição local continua disponível pelos HTML originais e pelo servidor Python na porta 8000.

## Vercel

O projeto identificado pelo repositório é `ciclo-de-estudos-local`. A [homologação estável](https://ciclo-de-estudos-local-git-codex-626fb9-emanuelalcanfor01-6667.vercel.app/) acompanha a branch `codex/modernizacao-privada-segura` e usa o Supabase `ciclo-de-estudos-privado-hml`. O alias da branch tem uma exceção de proteção da Vercel para abrir a entrada do aplicativo. O Supabase Auth e a aprovação administrativa controlam o acesso aos estudos. As URLs individuais dos deploys continuam sujeitas à proteção da Vercel.

O `APP_URL` desse preview está restrito à branch de homologação e usa o alias estável. No Supabase de homologação, mantenha o alias como **Site URL** e permita o retorno exato `/auth/callback`. Use o alias para entrar, cadastrar ou recuperar senha. Para previews sem `APP_URL`, o código usa `VERCEL_URL`. Páginas, APIs e respostas privadas usam `no-store`.

| Variável | Configuração |
| --- | --- |
| `APP_URL` | Origem HTTPS canônica em produção, sem caminho |
| `SUPABASE_URL` | URL do projeto Supabase do mesmo ambiente |
| `SUPABASE_PUBLISHABLE_KEY` | Chave publicável do projeto do mesmo ambiente |
| `RECOVERY_COOKIE_SECRET` | Segredo independente por ambiente, configurado como sensível |

## Critérios de promoção

1. Verifique os commits, as migrações, os testes no preview, a proteção de deployment e as configurações do Auth.
2. Valide SMTP, cadastro, confirmação, recuperação e alteração de senha com contas de teste. Teste o backup operacional e o procedimento de restauração.
3. Antes da publicação definitiva, valide como o proprietário cadastrará e confirmará a conta inicial. Execute o bootstrap no banco correto e valide TOTP em uma janela controlada de ativação. Consulte [Administração](administracao.md) e [Reversão](rollback.md).
4. Só após a homologação promova a versão usando a origem de produção, as variáveis desse ambiente e o projeto Supabase privado de produção. Preserve o deployment anterior como referência de reversão.
