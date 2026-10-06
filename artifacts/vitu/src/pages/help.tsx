import { useState, type FormEvent } from "react";
import { useAuth, useUser } from "@clerk/react";
import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LifeBuoy, Loader2, Send, CheckCircle2 } from "lucide-react";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function HelpPage() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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
        body: JSON.stringify({ subject, message }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Your request could not be sent. Please try again.");

      setSubject("");
      setMessage("");
      setSubmitted(true);
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "Your request could not be sent. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Layout>
      <main className="container mx-auto max-w-3xl px-4 py-12 md:px-8 md:py-16">
        <div className="mb-8 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <LifeBuoy size={24} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">How can we help?</h1>
          <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
            Send a message to the Vitu Movies team. Your account details will be included so we can follow up.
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
              <CardTitle>Sign in to contact support</CardTitle>
              <CardDescription>
                Help requests are linked to your Vitu account so the team can identify and assist you.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button asChild><Link href="/sign-in">Sign in</Link></Button>
              <Button variant="outline" asChild><Link href="/sign-up">Create an account</Link></Button>
            </CardContent>
          </Card>
        ) : submitted ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="text-primary" size={20} /> Request sent
              </CardTitle>
              <CardDescription>
                Your message has been saved. The team will use {user?.primaryEmailAddress?.emailAddress ?? "your account contact details"} to follow up.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={() => setSubmitted(false)}>Send another request</Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Send a help request</CardTitle>
              <CardDescription>
                Signed in as {user?.primaryEmailAddress?.emailAddress ?? user?.fullName ?? "your Vitu account"}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="help-subject">Subject</Label>
                  <Input
                    id="help-subject"
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    minLength={4}
                    maxLength={140}
                    placeholder="What do you need help with?"
                    required
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="help-message">Message</Label>
                  <Textarea
                    id="help-message"
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    minLength={10}
                    maxLength={5000}
                    rows={7}
                    placeholder="Describe the issue or question. Please don’t include passwords or payment details."
                    required
                    disabled={isSubmitting}
                  />
                  <p className="text-right text-xs text-muted-foreground">{message.length}/5000</p>
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="submit" disabled={isSubmitting || subject.trim().length < 4 || message.trim().length < 10} className="gap-2">
                  {isSubmitting ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
                  {isSubmitting ? "Sending…" : "Send request"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </main>
    </Layout>
  );
}
