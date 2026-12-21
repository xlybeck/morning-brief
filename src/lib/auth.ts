export const ALLOWED_USER_ID =
  process.env.ALLOWED_USER_ID?.trim() || '50b013dd-1d54-4180-bf76-0105b8562707';

export const ALLOWED_USER_EMAIL = (
  process.env.ALLOWED_USER_EMAIL?.trim() || 'christer.lybeck@gmail.com'
).toLowerCase();

export function isAllowedIdentity(identity: {
  id?: string | null;
  email?: string | null;
}): boolean {
  const id = identity.id?.trim() || '';
  const email = identity.email?.trim().toLowerCase() || '';

  if (id && email) {
    return id === ALLOWED_USER_ID && email === ALLOWED_USER_EMAIL;
  }
  if (id) {
    return id === ALLOWED_USER_ID;
  }
  if (email) {
    return email === ALLOWED_USER_EMAIL;
  }
  return false;
}
