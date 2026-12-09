export type SectionPageProps = {
  params: Promise<{ section: string; workspace: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
