# Testes

```powershell
npm ci
npm run lint
npm run typecheck
npm test
npm audit --audit-level=high
npm run build
npx playwright install chromium
npm run test:e2e
```

O lint verifica sintaxe e a ausência de manipuladores inline nos documentos gerados. O TypeScript valida os contratos do servidor. Os testes Node cobrem validação, tamanho, origem e serialização. O PostgreSQL executado no PGlite aplica as migrações e valida grants, RLS, MFA, autorização, idempotência, conflito, retenção e revogação. O schema de Auth do PGlite é uma representação controlada para testes. O GoTrue verdadeiro é exercitado separadamente na homologação.

Os testes Playwright públicos rodam sem banco. A suíte completa usa usuários sintéticos pré-configurados no Supabase de homologação, com e-mail confirmado para as contas fictícias de estudante, pendente e administrador, e uma conta fictícia sem confirmação. Defina `CICLO_TEST_PASSWORD` para as senhas de teste. Se o administrador de teste já tiver um fator TOTP, defina também `CICLO_TEST_TOTP`. Use um projeto isolado, pois o teste grava dados e revoga acessos das contas sintéticas. `CICLO_TEST_BASE_URL` permite apontar para um preview cujo acesso esteja autorizado. `CICLO_TEST_CHROME=1` usa o Chrome instalado no Windows.

As capturas de entrada, painel, estados de acesso e administração são gravadas em `test-results`. As diferenças relevantes do login são relacionadas ao novo cadastro, ao link de confirmação e à recuperação real. Os testes verificam foco, largura móvel, contraste na recuperação, carregamento dos módulos e aplicação dos três temas.
