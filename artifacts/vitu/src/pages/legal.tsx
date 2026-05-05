import { Layout } from "@/components/layout";
import { useSiteSettings } from "@/hooks/use-settings";
import { Loader2 } from "lucide-react";

function renderMarkdown(text: string) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let paragraph: string[] = [];
  let listItems: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(
        <p key={`p-${blocks.length}`} className="text-muted-foreground leading-relaxed mb-4">
          {paragraph.join(" ")}
        </p>
      );
      paragraph = [];
    }
  };
  const flushList = () => {
    if (listItems.length) {
      blocks.push(
        <ul key={`ul-${blocks.length}`} className="list-disc list-inside space-y-2 mb-4 text-muted-foreground">
          {listItems.map((it, i) => (
            <li key={i}>{it}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith("# ")) {
      flushParagraph();
      flushList();
      blocks.push(
        <h1 key={`h1-${blocks.length}`} className="text-3xl md:text-4xl font-bold text-foreground mb-6 mt-8 first:mt-0">
          {line.slice(2)}
        </h1>
      );
    } else if (line.startsWith("## ")) {
      flushParagraph();
      flushList();
      blocks.push(
        <h2 key={`h2-${blocks.length}`} className="text-2xl font-semibold text-foreground mb-3 mt-6">
          {line.slice(3)}
        </h2>
      );
    } else if (line.startsWith("- ")) {
      flushParagraph();
      listItems.push(line.slice(2));
    } else if (line === "") {
      flushParagraph();
      flushList();
    } else {
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}

export function LegalPage({ which }: { which: "terms" | "privacy" | "refund" }) {
  const { data, isLoading } = useSiteSettings();

  const titleMap = {
    terms: "Terms & Conditions",
    privacy: "Privacy Policy",
    refund: "Refund Policy",
  };
  const contentKey = `${which}_content` as keyof typeof data extends never ? string : `${typeof which}_content`;
  const content = data ? (data as any)[contentKey] : "";

  return (
    <Layout>
      <div className="container mx-auto px-4 md:px-8 py-10 md:py-16 max-w-3xl">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="animate-spin text-primary" size={32} />
          </div>
        ) : (
          <article className="prose prose-invert max-w-none">
            {!content || !content.trim().startsWith("#") ? (
              <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-6">{titleMap[which]}</h1>
            ) : null}
            {renderMarkdown(content || "")}
          </article>
        )}
      </div>
    </Layout>
  );
}

export default LegalPage;
