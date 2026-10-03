export const ACCOUNT_PASSWORD_POLICY_MESSAGE =
  "Password must be at least 8 characters and include at least one letter, one number, and one symbol.";

export function isValidAccountPassword(password: string): boolean {
  return (
    password.length >= 8 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9\s]/.test(password)
  );
}