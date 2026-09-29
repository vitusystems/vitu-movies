import { Button } from "@/components/ui/button";
import type { MovieCardLayout } from "@/components/movie-card-layout";

const options: { value: MovieCardLayout; label: string; description: string }[] = [
  { value: "grid", label: "Grid", description: "Show multiple movie cards per row" },
  { value: "stacked", label: "Stack", description: "Show one movie poster with details below" },
  { value: "horizontal", label: "List", description: "Show the poster on the left and details on the right" },
];

export function MovieCardLayoutToggle({
  value,
  onChange,
}: {
  value: MovieCardLayout;
  onChange: (layout: MovieCardLayout) => void;
}) {
  return (
    <div role="group" aria-label="Movie card layout" className="inline-flex shrink-0 items-center gap-1">
      {options.map((option) => (
        <Button
          key={option.value}
          type="button"
          variant={value === option.value ? "default" : "outline"}
          size="sm"
          aria-label={option.description}
          aria-pressed={value === option.value}
          title={option.description}
          onClick={() => onChange(option.value)}
          className="h-8 px-2.5 text-xs"
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}