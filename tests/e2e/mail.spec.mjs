import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';

const mailpit = process.env.CICLO_TEST_MAILPIT;
test.skip(!mailpit, 'Requer a infraestrutura Supabase local com Mailpit.');

async function messageCode(request, email, subject) {
  let message;
  let recipients = 0;
  await expect.poll(async () => {
    const list = await request.get(mailpit + '/api/v1/messages');
    if (!list.ok()) return { mailbox: list.status(), recipients: 0, matchingSubject: false };
    const candidates = (await list.json()).messages.filter(item =>
      item.To.some(address => address.Address.toLowerCase() === email));
    recipients = candidates.length;
    message = candidates.find(item => item.Subject === subject);
    return { mailbox: list.status(), recipients: Math.min(recipients, 1), matchingSubject: Boolean(message) };
  }, { timeout: 15_000 }).toEqual({ mailbox: 200, recipients: 1, matchingSubject: true });
  const detail = await request.get(mailpit + '/api/v1/message/' + message.ID);
  const emailBody = await detail.json();
  const code = (emailBody.Text || emailBody.HTML).match(/\b\d{6}\b/)?.[0];
  expect(Boolean(code)).toBe(true);
  return code;
}

test('cadastro, confirmação e recuperação com GoTrue e SMTP de teste', async ({ page, request }) => {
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
  const confirmed = await messageCode(request, email, 'Confirme seu e-mail');
  await page.getByLabel('Código do e-mail').fill(confirmed);
  await page.getByRole('button', { name: 'Verificar código' }).click();
  await expect(page.getByRole('heading', { name: 'Acesso em análise' })).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();

  await page.getByRole('button', { name: 'Esqueceu sua senha?' }).click();
  await page.locator('#demoEmail').fill(email);
  await page.getByRole('button', { name: 'Enviar código' }).click();
  await expect(page.getByRole('heading', { name: 'Verificar recuperação' })).toBeVisible();
  const reset = await messageCode(request, email, 'Recupere sua senha');
  await page.getByLabel('Código do e-mail').fill(reset);
  await page.getByRole('button', { name: 'Verificar código' }).click();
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
