export const PASSWORD_POLICY_MESSAGE =
  "Use at least 8 characters, including at least one letter, one number, and one symbol.";

export function getPasswordRequirements(password: string) {
  return [
    { key: "length", label: "At least 8 characters", met: password.length >= 8 },
    { key: "letter", label: "At least one letter", met: /[A-Za-z]/.test(password) },
    { key: "number", label: "At least one number", met: /\d/.test(password) },
    {
      key: "symbol",
      label: "At least one symbol (such as ! or #)",
      met: /[^A-Za-z0-9\s]/.test(password),
    },
  ];
}

export function isValidAccountPassword(password: string) {
  return getPasswordRequirements(password).every((requirement) => requirement.met);
}