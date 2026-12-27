import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { SECTIONS } from "@/lib/work";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/work", ...SECTIONS.map(({ slug }) => `/work/${slug}`), "/experiments"].map((path) => ({
    url: `${SITE_URL}${path}`,
  }));
}
