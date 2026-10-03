import { getPasswordRequirements } from "@/lib/password-policy";

export function PasswordRequirements({ password }: { password: string }) {
  return (
    <ul className="mt-2 grid gap-1 text-xs text-muted-foreground" aria-label="Password requirements">
      {getPasswordRequirements(password).map((requirement) => (
        <li
          key={requirement.key}
          className={requirement.met ? "text-primary" : "text-muted-foreground"}
        >
          <span aria-hidden="true" className="mr-2">
            {requirement.met ? "✓" : "○"}
          </span>
          {requirement.label}
        </li>
      ))}
    </ul>
  );
}