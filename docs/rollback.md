# Reversão

O repositório local tem a tag `restauracao/privado-pre-nuvem` no commit `53ec77d`. A cópia verificada inclui `historico.bundle` e `codigo-local.tar` em pasta irmã do projeto. O primeiro preserva as referências Git, e o segundo inclui também as mudanças locais prévias e as referências visuais.

Para examinar uma cópia sem alterar o checkout, clone o bundle em um diretório novo. Extraia o tar em outro diretório vazio quando precisar do estado literal do checkout. Preserve a origem original do navegador para abrir os dados locais que ainda não foram exportados.

```powershell
git bundle verify "$backup\historico.bundle"
git clone "$backup\historico.bundle" "$destinoNovo"
tar -tf "$backup\codigo-local.tar"
```

Em Vercel, escolha um deployment anterior compatível com o esquema de dados. Faça backup antes de reverter. Evite desfazer migrações automáticas em produção. Caso uma versão anterior não entenda os dados atuais, restaure primeiro em um projeto isolado ou prepare uma migração de compatibilidade. Uma reversão para o aplicativo local restaura o comportamento local e deixa os registros da nuvem no Supabase.
