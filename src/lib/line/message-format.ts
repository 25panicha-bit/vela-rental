type Section = string | readonly (string | null | undefined)[] | null | undefined;

export function formatLineMessage(...sections: Section[]): string {
  return sections.map((section) => {
    if (typeof section === "string") return section.trim();
    return section?.map((line) => line?.trim()).filter(Boolean).join("\n");
  }).filter(Boolean).join("\n\n");
}
