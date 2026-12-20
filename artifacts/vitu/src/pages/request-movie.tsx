import { useState, type FormEvent } from "react";
import { useAuth, useUser } from "@clerk/react";
import { Link } from "wouter";
import { Film, Loader2, Send, CheckCircle2 } from "lucide-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const currentRequestUrl = `${window.location.pathname}${window.location.search}`;
const signInUrl = `${basePath}/sign-in?returnTo=${encodeURIComponent(currentRequestUrl)}`;

export default function RequestMoviePage() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const [title, setTitle] = useState(() =>
    new URLSearchParams(window.location.search).get("movie")?.trim().slice(0, 100) ?? "",
  );
  const [details, setDetails] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    setError("");
    setIsSubmitting(true);

    try {
      const token = await getToken();
      if (!token) throw new Error("Your sign-in session expired. Sign in again to send your request.");

      const response = await fetch(`${basePath}/api/help-requests`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          subject: `Movie request: ${cleanTitle}`,
          message: [
            `Please add "${cleanTitle}" to Vitu Movies.`,
            details.trim() ? `\nAdditional details: ${details.trim()}` : "",
          ].join("\n"),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error ?? "Your movie request could not be sent. Please try again.");
      }

      setSubmitted(true);
    } catch (submissionError) {
      setError(submissionError instanceof Error
        ? submissionError.message
        : "Your movie request could not be sent. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Layout>
      <main className="container mx-auto max-w-2xl px-4 py-12 md:px-8 md:py-16">
        <div className="mb-8 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Film size={24} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Request a movie</h1>
          <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
            Send a private request to the Vitu Movies team. Requests appear in the admin dashboard, not in the WhatsApp group.
          </p>
        </div>

        {!isLoaded ? (
          <Card>
            <CardContent className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
              <Loader2 className="animate-spin" size={18} /> Loading your account…
            </CardContent>
          </Card>
        ) : !isSignedIn ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in to send a private request</CardTitle>
              <CardDescription>Your request will be linked to your Vitu account.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild><Link href={signInUrl}>Sign in</Link></Button>
            </CardContent>
          </Card>
        ) : submitted ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="text-primary" size={20} /> Request sent
              </CardTitle>
              <CardDescription>
                Your request for “{title.trim()}” was sent privately to the Vitu Movies team.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={() => setSubmitted(false)}>Request another movie</Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Suggest a movie</CardTitle>
              <CardDescription>
                Signed in as {user?.primaryEmailAddress?.emailAddress ?? user?.fullName ?? "your Vitu account"}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="movie-request-title">Movie or series title</Label>
                  <Input
                    id="movie-request-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    maxLength={100}
                    placeholder="Enter the title you want to watch"
                    required
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="movie-request-details">Details (optional)</Label>
                  <Textarea
                    id="movie-request-details"
                    value={details}
                    onChange={(event) => setDetails(event.target.value)}
                    maxLength={1000}
                    rows={4}
                    placeholder="Add the year, language, or other details to help us find it."
                    disabled={isSubmitting}
                  />
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="submit" disabled={isSubmitting || !title.trim()} className="gap-2">
                  {isSubmitting ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
                  {isSubmitting ? "Sending…" : "Send privately"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </main>
    </Layout>
  );
}
