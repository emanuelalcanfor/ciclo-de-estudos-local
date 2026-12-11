import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const mailpit = process.env.CICLO_TEST_MAILPIT;
test.skip(!mailpit, 'Requer a infraestrutura Supabase local com Mailpit.');

async function completeEmail(page, request, email, type) {
  let message;
  const expectedCount = type === 'signup' ? 1 : 2;
  await expect.poll(async () => {
    const list = await request.get(mailpit + '/api/v1/messages');
    if (!list.ok()) return 0;
    const candidates = (await list.json()).messages.filter(item =>
      item.To.some(address => address.Address.toLowerCase() === email));
    message = candidates[0];
    return candidates.length;
  }, { timeout: 15_000 }).toBe(expectedCount);
  const detail = await request.get(mailpit + '/api/v1/message/' + message.ID);
  const emailBody = await detail.json();
  const link = emailBody.HTML.match(/href="([^"]+\/auth\/v1\/verify\?[^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  const code = emailBody.HTML.match(/<strong>(\d{6})<\/strong>/)?.[1];
  expect(Boolean(link || code), 'O e-mail de teste contém um meio de verificação').toBe(true);
  console.log(`Mailpit ${type}: link=${Boolean(link)} código=${Boolean(code)}`);
  if (code && (type === 'signup' || !link)) {
    await page.getByLabel('Código do e-mail').fill(code);
    await page.getByRole('button', { name: 'Verificar código' }).click();
  } else {
    expect(new URL(link).searchParams.get('type')).toBe(type);
    await page.goto(link);
  }
}

test('cadastro, confirmação e recuperação com GoTrue e SMTP de teste', async ({ page, request }) => {
  for (const template of ['confirmation', 'recovery']) {
    const markup = await readFile(`supabase/templates/${template}.html`, 'utf8');
    expect(markup).toContain('href="{{ .ConfirmationURL }}"');
    expect(markup).toContain('<strong>{{ .Token }}</strong>');
  }
  const id = randomBytes(6).toString('hex');
  const email = `ciclo-${id}@example.com`;
  const previous = `Aa!4-${randomBytes(12).toString('hex')}`;
  const updated = `Aa!7-${randomBytes(12).toString('hex')}`;
  await page.goto('/?view=register');
  await page.locator('#localName').fill('Pessoa de teste');
  await page.locator('#demoEmail').fill(email);
  await page.locator('#demoPassword').fill(previous);
  await page.locator('#demoConfirmPassword').fill(previous);
  const signup = page.waitForResponse(response => response.url().endsWith('/api/auth/register'));
  await page.locator('#localAuthForm button[type=submit]').click();
  expect((await signup).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Confirmar e-mail' })).toBeVisible();
  await completeEmail(page, request, email, 'signup');
  await expect(page.getByRole('heading', { name: 'Acesso em análise' })).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();

  await page.getByRole('button', { name: 'Esqueceu sua senha?' }).click();
  await page.locator('#demoEmail').fill(email);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await expect(page.getByRole('heading', { name: 'Verificar recuperação' })).toBeVisible();
  await completeEmail(page, request, email, 'recovery');
  await expect(page.getByRole('heading', { name: 'Definir nova senha' })).toBeVisible();
  await page.locator('#demoPassword').fill(updated);
  await page.locator('#demoConfirmPassword').fill(updated);
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.locator('#demoEmail').fill(email);
  await page.locator('#demoPassword').fill(updated);
  await page.locator('#localAuthForm button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Acesso em análise' })).toBeVisible();
});
