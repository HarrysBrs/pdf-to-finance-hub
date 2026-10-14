import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Razão — Conversor de extratos bancários para Excel" },
      { name: "description", content: "Converta extratos em PDF do BB, Banrisul, Itaú e Santander para Excel, por empresa e mês." },
      { property: "og:title", content: "Razão — Conversor de extratos bancários" },
      { property: "og:description", content: "Extratos em PDF convertidos para Excel, organizados por empresa e mês." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/empresas" });
  },
});
