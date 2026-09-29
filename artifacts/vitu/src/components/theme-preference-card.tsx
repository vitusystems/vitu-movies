import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const themes = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "system", label: "System", Icon: Monitor },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

export function ThemePreferenceCard() {
  const { theme, setTheme } = useTheme();
  const selectedTheme = theme ?? "system";

  return (
    <Card className="border-border/50 bg-card">
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
        <CardDescription>Choose a theme or follow your device setting.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Theme preference">
          {themes.map(({ value, label, Icon }) => (
            <Button
              key={value}
              type="button"
              variant={selectedTheme === value ? "default" : "outline"}
              aria-pressed={selectedTheme === value}
              onClick={() => setTheme(value)}
              className="gap-2"
            >
              <Icon size={16} />
              {label}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}