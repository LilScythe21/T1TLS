export function isExternal(href: string): boolean {
  return /^https?:\/\//i.test(href) || href.startsWith("mailto:");
}

export function linkAttrs(href: string): { target?: string; rel?: string } {
  if (!/^https?:\/\//i.test(href)) return {};
  return { target: "_blank", rel: "noopener noreferrer" };
}
