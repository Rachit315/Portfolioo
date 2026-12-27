import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SECTIONS } from "@/lib/work";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => SECTIONS.map(({ slug }) => ({ slug }));

const find = async (params: Props["params"]) => {
  const { slug } = await params;
  return SECTIONS.find((section) => section.slug === slug);
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const section = await find(params);
  return { title: `${section?.title} | Rachit`, description: section?.intro };
}

export default async function SectionPage({ params }: Props) {
  const section = await find(params);
  if (!section) notFound();
  return <h1 className="visually-hidden">{section.title}</h1>;
}
