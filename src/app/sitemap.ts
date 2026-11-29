import type { MetadataRoute } from "next";

// Production sitemap. Lists publicly-reachable static & core topic pages
// (dynamic safety-reviewed /watch/[slug] URLs live in /video-sitemap.xml).
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://learn.alolabs.net").replace(/\/+$/, "");

const CORE_TOPIC_SLUGS = [
  "parents-of-toddlers",
  "parents-of-preschool-children",
  "early-learning",
  "language-development",
  "child-psychology-and-development",
  "parenting-education",
  "home-learning",
  "educational-activities",
  "family-learning-routines",
  "bengali-and-english-learning",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    {
      url: SITE_URL,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/contact`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/login`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    ...CORE_TOPIC_SLUGS.map((slug) => ({
      url: `${SITE_URL}/topics/${slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
