export type Project = {
  title: string;
  date?: string;
  /** May contain inline HTML such as <strong>. */
  subtitle: string;
  /** A short write-up shown under the subtitle. */
  about?: string;
  link?: string;
  code?: string;
  image?: string;
  imageAlt?: string;
  fit?: "contain";
  notes?: string;
};

export const projects: Project[] = [
  {
    title: "Charge Screen Time",
    date: "Dec 2025 – Present",
    subtitle: "Balance-based app blocking built on Apple's Family Controls &amp; Managed Settings",
    link: "https://chargescreentime.app/?utm_source=rpisani&utm_medium=referral&utm_campaign=projects",
    image: "./assets/img/charge_screen_time.webp",
    imageAlt: "Charge Screen Time logo, a green charging ring around a lightning bolt",
    fit: "contain",
    notes: "Live on the App Store",
  },
  {
    title: "BulletApply",
    date: "Oct 2025 – Present",
    subtitle: "Chrome extension that ranks your resume bullets against each job posting and packs the best onto one full page",
    link: "https://bulletapply.com/?utm_source=rpisani&utm_medium=referral&utm_campaign=projects",
    image: "./assets/img/bullet_apply.webp",
    imageAlt: "BulletApply logo, blue resume lines with a bullet",
    fit: "contain",
    notes: "Live at https://bulletapply.com",
  },
  {
    title: "UseMindful",
    date: "Jan 2026 – Present",
    subtitle: "Chrome extension for blocking distracting sites, timed focus sessions &amp; intentional breaks",
    link: "https://chromewebstore.google.com/detail/usemindful/gefcckoeedcajhphekhcochmogbdoain",
    code: "https://github.com/romanobro56/Simple-Blocker",
    image: "./assets/img/usemindful.webp",
    imageAlt: "UseMindful icon, a white X on blue",
    fit: "contain",
    notes: "Live on the Chrome Web Store",
  },
  {
    title: "NYC Rail Map",
    date: "Dec 2026",
    subtitle: "Interactive map of the subway, PATH, LIRR, Metro-North and NJ Transit that shows how far anywhere is from the places you go",
    about:
      "Click a line to highlight it end to end. Save a few places, then click any spot, or search an address or neighborhood, to see the route, travel time and number of exchanges to each one. Heatmaps color the city by average travel time, by typical rent, and by where the two overlap best. The trip planner runs in your browser on the published timetables, with no server or paid API behind it.",
    link: "/nyc-rail-map/",
    image: "./assets/img/nyc_rail_map.webp",
    imageAlt: "Map of New York with its rail lines drawn in their own colors",
    notes: "Live on this site",
  },
];
