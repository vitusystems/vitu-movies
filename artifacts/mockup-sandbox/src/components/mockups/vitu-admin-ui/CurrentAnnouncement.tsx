import "./_group.css";

interface AnnouncementForm {
  heading: string;
  body: string;
  bannerColor: string;
  textColor: string;
  headingColor: string;
  fontSize: string;
  headingSize: string;
  fontFamily: string;
  fontWeight: string;
  headingWeight: string;
  buttonText: string;
  buttonColor: string;
  buttonTextColor: string;
}

function AnnouncementPreview({ form }: { form: AnnouncementForm }) {
  return (
    <div
      style={{ backgroundColor: form.bannerColor }}
      className="w-full rounded-lg px-4 py-3 flex items-start gap-3 min-h-[56px]"
    >
      <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
        {form.heading && (
          <span
            style={{
              color: form.headingColor,
              fontSize: `${form.headingSize}px`,
              fontFamily: form.fontFamily,
              fontWeight: form.headingWeight,
            }}
            className="shrink-0"
          >
            {form.heading}
          </span>
        )}
        {form.body && (
          <span
            style={{
              color: form.textColor,
              fontSize: `${form.fontSize}px`,
              fontFamily: form.fontFamily,
              fontWeight: form.fontWeight,
            }}
          >
            {form.body}
          </span>
        )}
        {form.buttonText && (
          <span
            style={{
              backgroundColor: form.buttonColor,
              color: form.buttonTextColor,
              fontFamily: form.fontFamily,
            }}
            className="inline-flex items-center shrink-0 px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap"
          >
            {form.buttonText}
          </span>
        )}
      </div>
      <span style={{ color: form.textColor }} className="text-sm opacity-60 shrink-0">✕</span>
    </div>
  );
}

const sampleForm: AnnouncementForm = {
  heading: "New on Vitu",
  body: "Discover this week's hand-picked movies and series.",
  bannerColor: "#1e3a24",
  textColor: "#e8f5e2",
  headingColor: "#4ade80",
  fontSize: "14",
  headingSize: "18",
  fontFamily: "Inter",
  fontWeight: "400",
  headingWeight: "700",
  buttonText: "Explore now",
  buttonColor: "#4ade80",
  buttonTextColor: "#0d1f11",
};

export function CurrentAnnouncement() {
  return (
    <main className="dark min-h-screen bg-background p-6 flex items-start">
      <AnnouncementPreview form={sampleForm} />
    </main>
  );
}