import { useQuery } from "@tanstack/react-query";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export type SiteSettings = {
  terms_content: string;
  privacy_content: string;
  refund_content: string;
  twitter_url: string;
  whatsapp_url: string;
  tiktok_url: string;
  facebook_url: string;
  instagram_url: string;
  get_app_banner_enabled: string;
  christmas_design_enabled: string;
  christmas_greeting_text: string;
  whatsapp_group_invite_url: string;
  whatsapp_channel_invite_url: string;
  whatsapp_help_line: string;
  movie_category_themes: string;
};

export function useSiteSettings() {
  return useQuery<SiteSettings>({
    queryKey: ["site-settings"],
    queryFn: async () => {
      const res = await fetch(`${basePath}/api/settings`);
      if (!res.ok) throw new Error("Failed to fetch settings");
      return res.json();
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}
