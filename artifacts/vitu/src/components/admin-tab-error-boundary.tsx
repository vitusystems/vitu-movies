import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = { children: ReactNode };
type State = { hasError: boolean };

export class AdminTabErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Admin tab failed to render", error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="flex min-h-dvh items-center justify-center bg-background p-4">
        <section
          role="alert"
          data-testid="admin-tab-error-state"
          className="w-full max-w-lg rounded-xl border border-destructive/30 bg-card p-6 text-center shadow-sm"
        >
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle size={22} />
          </div>
          <h1 className="text-xl font-semibold">This admin section could not be displayed</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The section encountered an unexpected error. Reload it or return to the dashboard.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button onClick={() => window.location.reload()} className="gap-2" data-testid="button-reload-admin-tab">
              <RefreshCw size={15} />
              Reload section
            </Button>
            <Button asChild variant="outline" data-testid="link-admin-dashboard">
              <a href={`${import.meta.env.BASE_URL.replace(/\/$/, "")}/admin/dashboard`}>Go to dashboard</a>
            </Button>
          </div>
        </section>
      </main>
    );
  }
}
